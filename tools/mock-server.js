'use strict';

// Servidor de desarrollo: sirve la app en :8000 y simula en :4533 la parte de la
// API Subsonic que usa Sonaris, incluido el comportamiento de stream.view de
// Navidrome (original con rangos; transcodificación nueva sin rangos).
// NO sustituye a una prueba contra un Navidrome real.
// Uso: node tools/mock-server.js CARPETA_DE_MUSICA   (necesita ffmpeg y ffprobe)

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawn } = require('node:child_process');

const APP = path.join(__dirname, '..');
const MUSIC = path.resolve(process.argv[2] || 'music');
const USERS = { admin: 'prueba123', amiga: 'prueba123' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json',
  '.flac': 'audio/flac', '.mp3': 'audio/mpeg', '.wv': 'audio/x-wavpack' };
const streamLog = [];

function scan(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return scan(full);
    return /\.(flac|mp3|wv)$/.test(entry.name) ? [full] : [];
  });
}

const id = (text) => crypto.createHash('md5').update(text).digest('hex').slice(0, 12);

const songs = scan(MUSIC).sort().map((file) => {
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', file]));
  const tags = Object.fromEntries(Object.entries(probe.format.tags || {}).map(([k, v]) => [k.toLowerCase(), v]));
  const suffix = path.extname(file).slice(1);
  const album = tags.album || 'Sin álbum';
  const artist = tags.artist || 'Desconocido';
  return { file, id: id(file), title: tags.title || path.basename(file), artist, album,
    albumId: 'al-' + id(album), artistId: 'ar-' + id(artist), coverArt: 'al-' + id(album),
    duration: Math.round(Number(probe.format.duration)), suffix,
    bitRate: Math.round(Number(probe.format.bit_rate) / 1000), genre: tags.genre || '',
    track: Number(tags.track) || 0, year: Number(tags.date) || 0,
    lyrics: tags.lyrics || tags['lyrics-xxx'] || '' };
});
const publicSong = ({ file, lyrics, ...song }) => song;
const albums = [...new Set(songs.map((song) => song.albumId))].map((albumId) => {
  const own = songs.filter((song) => song.albumId === albumId);
  return { id: albumId, name: own[0].album, artist: own[0].artist, artistId: own[0].artistId,
    coverArt: albumId, songCount: own.length, year: own[0].year };
});
const artists = [...new Set(songs.map((song) => song.artistId))].map((artistId) => {
  const own = albums.filter((album) => album.artistId === artistId);
  return { id: artistId, name: own[0].artist, albumCount: own.length, coverArt: own[0].id };
});
const starred = new Set();
const playlists = [{ id: 'pl-1', name: 'Mañanas', owner: 'admin', public: false, ids: songs.slice(0, 3).map((s) => s.id) },
  { id: 'pl-2', name: 'De la comunidad', owner: 'amiga', public: true, ids: songs.slice(2).map((s) => s.id) }];
const playlist = (item, withSongs) => ({ id: item.id, name: item.name, owner: item.owner, public: item.public,
  comment: item.comment, songCount: item.ids.length, coverArt: item.ids.length ? songs.find((s) => s.id === item.ids[0]).albumId : undefined,
  entry: withSongs ? item.ids.map((songId) => publicSong(songs.find((s) => s.id === songId))) : undefined });

function subsonic(method, query, user) {
  const song = songs.find((item) => item.id === query.get('id'));
  const list = () => albums.slice();
  switch (method) {
    case 'ping': case 'scrobble': return {};
    case 'getUser': return { user: { username: user, adminRole: user === 'admin' } };
    case 'getAlbumList2': return { albumList2: { album: Number(query.get('offset')) ? [] : list() } };
    case 'getArtists': return { artists: { index: [{ name: 'A-Z', artist: artists }] } };
    case 'getArtist': return { artist: { ...artists.find((a) => a.id === query.get('id')),
      album: albums.filter((a) => a.artistId === query.get('id')) } };
    case 'getArtistInfo2': return { artistInfo2: {} };
    case 'getAlbum': return { album: { ...albums.find((a) => a.id === query.get('id')),
      song: songs.filter((s) => s.albumId === query.get('id')).map(publicSong) } };
    case 'getSong': return { song: song && publicSong(song) };
    case 'getRandomSongs': return { randomSongs: { song: songs.map(publicSong) } };
    case 'getGenres': return { genres: { genre: [{ value: 'Pop', songCount: 3 }, { value: 'Rock', songCount: 1 }] } };
    case 'getSongsByGenre': return { songsByGenre: { song: songs.filter((s) => s.genre === query.get('genre')).map(publicSong) } };
    case 'search3': {
      const needle = (query.get('query') || '').toLowerCase();
      const match = (text) => text.toLowerCase().split(' ').some((word) => needle.includes(word));
      return { searchResult3: { song: songs.filter((s) => match(s.title)).map(publicSong),
        album: albums.filter((a) => match(a.name)), artist: artists.filter((a) => match(a.name)) } };
    }
    case 'getStarred': return { starred: { song: songs.filter((s) => starred.has(s.id)).map(publicSong), album: [] } };
    case 'star': starred.add(query.get('id')); return {};
    case 'unstar': starred.delete(query.get('id')); return {};
    case 'getPlaylists': return { playlists: { playlist: playlists.map((item) => playlist(item)) } };
    case 'getPlaylist': return { playlist: playlist(playlists.find((p) => p.id === query.get('id')), true) };
    case 'createPlaylist': if (query.get('playlistId')) {
      playlists.find((p) => p.id === query.get('playlistId')).ids = query.getAll('songId'); return {};
    }
    playlists.push({ id: 'pl-' + (playlists.length + 1), name: query.get('name'), owner: user,
      ids: query.getAll('songId') }); return {};
    case 'updatePlaylist': {
      const target = playlists.find((p) => p.id === query.get('playlistId'));
      target.ids.push(...query.getAll('songIdToAdd'));
      query.getAll('songIndexToRemove').forEach((index) => target.ids.splice(Number(index), 1));
      return {};
    }
    case 'deletePlaylist': playlists.splice(playlists.findIndex((p) => p.id === query.get('id')), 1); return {};
    case 'getLyricsBySongId': return { lyricsList: { structuredLyrics: song && song.lyrics ? [{ synced: true,
      line: song.lyrics.split(/\r?\n/).map((line) => {
        const parts = line.match(/^\[(\d+):(\d+\.\d+)\](.*)$/);
        return parts ? { start: (Number(parts[1]) * 60 + Number(parts[2])) * 1000, value: parts[3] } : { value: line };
      }) }] : [] } };
    default: return {};
  }
}

function sendFile(request, response, file, headers) {
  const size = fs.statSync(file).size;
  const range = /bytes=(\d*)-(\d*)/.exec(request.headers.range || '');
  const base = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
    'Accept-Ranges': 'bytes', ...headers };
  let start = 0;
  let end = size - 1;
  if (range) {
    start = range[1] ? Number(range[1]) : size - Number(range[2]);
    end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    response.writeHead(206, { ...base, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
  } else response.writeHead(200, { ...base, 'Content-Length': size });
  if (request.method === 'HEAD') return response.end();
  fs.createReadStream(file, { start, end }).pipe(response);
}

http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  let query = url.searchParams;
  if (request.method === 'POST') {
    let body = '';
    for await (const chunk of request) body += chunk;
    query = new URLSearchParams(body);
  }
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' };
  if (request.method === 'OPTIONS') return response.writeHead(204, cors).end();
  if (url.pathname === '/__log') return response.writeHead(200, cors).end(JSON.stringify(streamLog));
  if (url.pathname === '/cdn-cgi/trace') return response.writeHead(200, cors).end('ip=203.0.113.7\n');
  const method = (url.pathname.match(/^\/rest\/(\w+)\.view$/) || [])[1];
  if (!method) return response.writeHead(404, cors).end();
  const user = query.get('u');
  const valid = USERS[user] && query.get('t') ===
    crypto.createHash('md5').update(USERS[user] + query.get('s')).digest('hex');
  const reply = (body) => response.writeHead(200, { ...cors, 'Content-Type': 'application/json' })
    .end(JSON.stringify({ 'subsonic-response': body }));
  if (!valid) return reply({ status: 'failed', error: { code: 40, message: 'Usuario o contraseña incorrectos' } });
  if (method === 'getCoverArt' || method === 'getAvatar') {
    const song = songs.find((s) => s.albumId === query.get('id') || s.id === query.get('id'));
    const cover = song && path.join(path.dirname(song.file), 'cover.jpg');
    return cover && fs.existsSync(cover) ? sendFile(request, response, cover, cors) : response.writeHead(404, cors).end();
  }
  if (method === 'stream') {
    const song = songs.find((s) => s.id === query.get('id'));
    if (!song) return response.writeHead(404, cors).end();
    const format = query.get('format') || 'raw';
    streamLog.push({ method: request.method, title: song.title, format, maxBitRate: query.get('maxBitRate'),
      timeOffset: query.get('timeOffset') });
    if (format === 'raw') return sendFile(request, response, song.file, cors);
    const output = { aac: ['-c:a', 'aac', '-f', 'adts'], mp3: ['-f', 'mp3'], flac: ['-c:a', 'flac', '-f', 'flac'] }[format];
    response.writeHead(200, { ...cors, 'Accept-Ranges': 'none',
      'Content-Type': { aac: 'audio/aac', mp3: 'audio/mpeg', flac: 'audio/flac' }[format] });
    if (request.method === 'HEAD') return response.end();
    const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-ss', query.get('timeOffset') || '0', '-i', song.file,
      '-map', '0:a:0', ...(format === 'flac' ? [] : ['-b:a', (query.get('maxBitRate') || '256') + 'k']), ...output, '-']);
    ffmpeg.stdout.pipe(response);
    return response.on('close', () => ffmpeg.kill());
  }
  reply({ status: 'ok', version: '1.16.1', ...subsonic(method, query, user) });
}).listen(4533, '127.0.0.1');

http.createServer((request, response) => {
  let pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.resolve(APP, '.' + pathname);
  if (!file.startsWith(APP + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return response.writeHead(404).end();
  }
  sendFile(request, response, file, { 'Cache-Control': 'no-cache' });
}).listen(8000, '127.0.0.1', () => console.log(`App en http://localhost:8000 · ${songs.length} canciones simuladas en :4533`));
