(function () {
  'use strict';

  // Teléfonos: solo se muestra el aviso de js/device.js.
  if (window.SonarisDevice && window.SonarisDevice.blocked) return;

  var connectForm = document.getElementById('connect-form');
  var connectView = document.getElementById('connect-view');
  var connectGallery = document.getElementById('connect-gallery');
  var socialProfileSetup = document.getElementById('social-profile-setup');
  var socialProfileForm = document.getElementById('social-profile-form');
  var socialProfileNickname = document.getElementById('social-profile-nickname');
  var socialProfileError = document.getElementById('social-profile-error');
  var socialProfileSubmit = document.getElementById('social-profile-submit');
  var socialProfileBack = document.getElementById('social-profile-back');
  var appShell = document.getElementById('app-shell');
  var connectGalleryGroups = Array.prototype.slice.call(
    connectGallery.querySelectorAll('.connect-gallery-group')
  );
  var connectGalleryBackdrops = Array.prototype.slice.call(
    connectGallery.querySelectorAll('.connect-gallery-backdrop')
  );
  var connectGalleryImages = Array.prototype.slice.call(
    connectGallery.querySelectorAll('.connect-gallery-image')
  );
  var connectGalleryProgress = Array.prototype.slice.call(
    connectGallery.querySelectorAll('.connect-gallery-progress span')
  );
  var passwordInput = document.getElementById('password');
  var passwordToggle = document.getElementById('password-toggle');
  var serverInput = document.getElementById('server-url');
  var usernameInput = document.getElementById('username');
  var rememberSessionButton = document.getElementById('remember-session');
  var connectError = document.getElementById('connect-error');
  var rememberedLogin = SonarisLoginStorage.read();
  var isRestoringSession = false;
  var libraryView = document.getElementById('library-view');
  var status = document.getElementById('connection-status');
  var message = document.getElementById('library-message');
  var items = document.getElementById('library-items');
  var title = document.getElementById('library-title');
  var libraryHeading = document.querySelector('.library-heading');
  var backButton = document.getElementById('back-button');
  var detailHeader = document.getElementById('detail-header');
  var createPlaylistButton = document.getElementById('create-playlist');
  var api = null;
  if (window.SonarisConnect) window.SonarisConnect.init('iPad', function () { return api; }, function () {
    return Boolean(ritmo && ritmo.getSnapshot().active);
  });
  var currentUserIsAdmin = false;
  var ritmo = null;
  var social = null;
  var ritmoSnapshot = { active: false, role: 'none', error: '' };
  var socialSnapshot = { ready: false, hasProfile: false, users: [], error: '' };
  var socialSearchQuery = '';
  var ritmoSearch = { query: '', songs: [], message: '' };
  var ritmoTrackCache = Object.create(null);
  var activeSection = 'home';
  var activePlaylist = null;
  var editingPlaylist = null;
  var releaseEditor = null;
  var pendingDeletePlaylist = null;
  var returnPlaylistId = null;
  var currentRoute = { type: 'section', section: 'home' };
  var routeHistory = [];
  var tabMemory = SonarisTabMemory.create();
  var navigationGeneration = 0;
  var codes = window.SonarisCode;
  if (codes) codes.init({
    mode: 'mobile',
    api: function () { return api; },
    route: function () { return navigationGeneration; },
    album: openAlbum, artist: openArtist, playlist: openPlaylist
  });

  var lastNonOverlayFocus = null;
  var localWelcomeGalleryItems = [];
  var welcomeGalleryItems = [];
  var welcomeGalleryOrder = [];
  var welcomeGalleryOrderIndex = 0;
  var welcomeGalleryActiveLayer = -1;
  var welcomeGalleryCurrentKeys = [];
  var welcomeGalleryGeneration = 0;
  var welcomeGalleryTimer = null;
  var homeFeatureTimer = null;
  var carouselId = 0;
  var carouselUpdates = [];
  var appToastTimer = null;
  var playlistsView = SonarisPlaylistsView.create({ items: document.getElementById('library-items') });
  var listenView = SonarisListenView.create({
    items: items,
    title: title,
    clearItems: clearItems,
    setMessage: setMessage,
    navigation: function () { return navigationGeneration; },
    covers: function (decorative) { return randomCovers(decorative); },
    artwork: function (kind, item) { return rankingArtwork(kind, item); },
    streamUrl: function (id) {
      // Con datos móviles la banda sonora del Wrapped también baja en AAC. Aquí no se
      // sabe el formato del archivo: con la conversión de Opus activa se pide siempre AAC.
      var quality = SonarisQuality.getState();
      return api.streamUrl(id, quality.effective === 'aac' || quality.opusAac ?
        { format: 'aac', maxBitRate: quality.bitrate } : { format: 'raw' });
    },
    startUrl: function (id, fraction) {
      // El original se adelanta solo; el AAC hay que pedirlo ya empezado.
      if (SonarisQuality.effective() !== 'aac') return null;
      return api.getSong(id).then(function (song) {
        var offset = Math.floor((song && song.duration || 0) * fraction);
        return offset ? api.streamUrl(id, { format: 'aac', maxBitRate: SonarisQuality.getState().bitrate,
          timeOffset: offset }) : null;
      });
    },
    createAudio: function () { return window.SonarisShell ? window.SonarisShell.storiesAudio() : new window.Audio(); },
    pausePlayer: function () { return pauseForStories(); },
    sleepDeadline: function () {
      return SonarisKVPlayer.sleepTimer ? SonarisKVPlayer.sleepTimer.getState().deadline : 0;
    },
    userName: function () { return api ? api.username : ''; },
    resolveTracks: function (tracks) { return resolveExternalTracks(tracks); },
    playlistApi: function () { return api; },
    extraSongs: function () {
      return api.getRandomSongs().then(function (songs) { return songs.map(function (song) { return song.id; }); });
    },
    albumSong: function (album) { return wrappedAlbumSong(album); },
    artistSong: function (artist, skip) { return wrappedArtistSong(artist, skip); },
    coverUrl: function (kind, item, size) {
      return rankingMatch(kind, item).then(function (match) {
        if (match && match.coverArt) return api.coverUrl(match.coverArt, size || 600);
        // Un artista sin portada propia puede traer su foto.
        return (kind === 'artists' && match && match.artistImageUrl) || null;
      });
    }
  });
  // Las historias del Wrapped traen su música: se pausa la cola y se devuelve
  // cómo retomarla. false = no se puede tocar el audio (invitado de Ritmo).
  function pauseForStories() {
    if (SonarisKVPlayer.isPlaybackLocked()) return false;
    // También si está reconectando: si no, volvería a sonar encima de las historias.
    if (!SonarisKVPlayer.isPlaybackActive()) return null;
    SonarisKVPlayer.pause();
    return function () {
      if (!SonarisKVPlayer.getPlaybackState().isPlaying) SonarisKVPlayer.resume();
    };
  }
  // Las escuchas de otras apps pueden llegar sin ID de Navidrome: se busca la canción.
  function resolveExternalTracks(tracks) {
    return Promise.all(tracks.map(function (track) {
      if (String(track.track_id).indexOf('externo:') !== 0) return null;
      return api.search(track.title + ' ' + track.artist).then(function (found) {
        var song = found.song.filter(function (entry) {
          return entry.title === track.title && entry.artist === track.artist;
        })[0];
        if (song) track.track_id = song.id;
      }).catch(function () { /* Sin ID solo falta la música de esa historia. */ });
    }));
  }
  // Portada de un puesto de Listen, buscada por nombre en Navidrome.
  var artworkSearches = {};
  // Botón que espera la segunda pulsación; sobrevive a los repintados de Social y Ritmo.
  var armedConfirm = '';
  // Los borrados de playlist van de uno en uno.
  var removalChain = Promise.resolve();
  function rankingMatch(kind, item) {
    if (!api) return Promise.resolve(null);
    var name = kind === 'tracks' ? item.title : item.name;
    var text = kind === 'artists' ? name : name + ' ' + item.artist;
    var key = api.serverUrl + '\n' + text;
    if (!artworkSearches[key]) {
      artworkSearches[key] = api.search(text);
      // Una búsqueda fallida no se recuerda: se repite la próxima vez.
      artworkSearches[key].catch(function () { delete artworkSearches[key]; });
    }
    return artworkSearches[key].then(function (found) {
      var list = kind === 'tracks' ? found.song : kind === 'albums' ? found.album : found.artist;
      var wanted = SonarisPlaylistsView.fold(name);
      var match = list.filter(function (entry) {
        return kind === 'tracks' && entry.id === item.track_id;
      })[0] || list.filter(function (entry) {
        return SonarisPlaylistsView.fold(entry.title && kind === 'tracks' ? entry.title : entry.name) === wanted;
      })[0];
      return match || null;
    });
  }

  function wrappedAlbumSong(album) {
    return rankingMatch('albums', album).then(function (match) {
      return match ? api.getAlbum(match.id) : { song: [] };
    }).then(function (found) {
      var song = found.song[Math.floor(Math.random() * found.song.length)];
      return song ? song.id : '';
    });
  }

  function wrappedArtistSong(artist, skip) {
    var wanted = SonarisPlaylistsView.fold(artist.name);
    return api.search(artist.name).then(function (found) {
      var own = found.song.filter(function (song) {
        var main = song.artists && song.artists[0] && song.artists[0].name;
        return (SonarisPlaylistsView.fold(main || '') === wanted ||
          SonarisPlaylistsView.fold(song.artist || '') === wanted) && skip.indexOf(song.id) < 0;
      });
      var song = own[Math.floor(Math.random() * own.length)];
      return song ? song.id : '';
    });
  }

  function rankingArtwork(kind, item) {
    return rankingMatch(kind, item).then(function (match) {
      if (!match || !(match.coverArt || match.artistImageUrl)) return null;
      var image = document.createElement('img');
      setCover(image, match.coverArt, 300, kind === 'artists' ? match.artistImageUrl : null);
      return image;
    });
  }
  // Portadas al azar para la pantalla de Wrapped bloqueado.
  function randomCovers(decorative) {
    var client = api;
    if (!api) return Promise.resolve([]);
    if (decorative) {
      return client.getAlbumList('random', 96).then(function (albums) {
        if (client !== api) return [];
        return albums.map(function (album) {
          return { name: album.name, coverArt: album.coverArt, url: function () {
            return client === api ? client.coverUrl(album.coverArt, 300) : null;
          } };
        });
      });
    }
    return api.getAlbumList('random').then(function (albums) {
      return albums.filter(function (album) { return album.coverArt; }).slice(0, 28).map(function (album) {
        var image = document.createElement('img');
        image.className = 'wrapped-wall-cover';
        setCover(image, album.coverArt, 300);
        return image;
      });
    });
  }

  function createIcon(name, className) {
    var image = document.createElement('img');
    image.className = 'ui-icon' + (className ? ' ' + className : '');
    image.src = 'assets/icons/' + name + '.svg?v=3';
    image.alt = '';
    image.setAttribute('aria-hidden', 'true');
    return image;
  }
  function setIcon(element, name, className) {
    element.textContent = '';
    if (element.tagName === 'BUTTON') element.classList.add('icon-only');
    element.appendChild(createIcon(name, className));
  }
  function setIconText(element, name, label, className) {
    setIcon(element, name, className);
    if (element.tagName === 'BUTTON') element.classList.remove('icon-only');
    element.appendChild(document.createTextNode(' ' + label));
  }

  function setStatus(text) {
    status.textContent = text;
    status.dataset.state = /^Conectado/.test(text) ? 'connected' :
      /Conectando|Preparando/.test(text) ? 'connecting' : 'offline';
  }
  function plural(count, one, many) {
    return count + ' ' + (Number(count) === 1 ? one : many);
  }

  function setMessage(text) {
    message.textContent = text || '';
    message.hidden = !text;
  }
  function showToast(text, playlistAdded) {
    var toast = document.getElementById('app-toast');
    if (!toast) return;
    if (appToastTimer !== null) window.clearTimeout(appToastTimer);
    toast.classList.toggle('is-playlist-added', Boolean(playlistAdded));
    toast.textContent = text;
    toast.hidden = false;
    toast.classList.remove('is-visible');
    window.requestAnimationFrame(function () { toast.classList.add('is-visible'); });
    appToastTimer = window.setTimeout(function () {
      toast.classList.remove('is-visible');
      appToastTimer = null;
      window.setTimeout(function () { if (appToastTimer === null) toast.hidden = true; }, 220);
    }, 4200);
  }
  function isRitmoGuest() {
    return Boolean(ritmo && ritmo.getSnapshot().active && ritmo.getSnapshot().role === 'guest');
  }
  function getOwnedPlaylists() {
    return api.getPlaylistsForUser(api.username).then(function (playlists) {
      return playlists.filter(function (playlist) {
        return !SonarisKVSocial.isInternalPlaylist(playlist.name);
      });
    });
  }
  function isOwnedPlaylist(playlist) {
    return Boolean(playlist && typeof playlist.owner === 'string' && api &&
      playlist.owner.toLowerCase() === String(api.username || '').toLowerCase());
  }
  function getCommunityPlaylists() {
    return api.getPlaylists().then(function (playlists) {
      var currentUsername = String(api.username || '').toLowerCase();
      return playlists.filter(function (playlist) {
        return playlist && typeof playlist.id === 'string' && playlist.id &&
          typeof playlist.name === 'string' && playlist.name.trim() &&
          typeof playlist.owner === 'string' &&
          playlist.owner.toLowerCase() !== currentUsername &&
          (currentUserIsAdmin || playlist.public === true) &&
          !SonarisKVSocial.isInternalPlaylist(playlist.name);
      });
    });
  }
  function queueTracksOrSuggest(tracks, index, selectedOnly, control) {
    if (!isRitmoGuest()) {
      SonarisKVPlayer.playQueue(tracks, api, index);
      return;
    }
    var suggestions = selectedOnly ? [tracks[index]] : tracks.slice(index);
    if (!suggestions[0]) {
      setMessage('No hay canciones disponibles para sugerir.');
      return;
    }
    if (suggestions.length !== 1) {
      setMessage('En Ritmo, sugiere las canciones una a una desde sus filas.');
      return;
    }
    if (control && control.disabled) return;
    if (control) control.disabled = true;
    var queueMode = ritmo.getSnapshot().queueMode || 'requests';
    ritmo.suggestTrack(suggestions[0].id).then(function () {
      setMessage('');
      showToast(queueMode === 'open' ?
        'Canción añadida a la cola compartida' : 'Canción solicitada');
    }).catch(function (error) {
      setMessage(error.message);
    }).then(function () {
      if (control) control.disabled = false;
    });
  }
  function refreshRitmoTrackActions() {
    var guest = isRitmoGuest();
    Array.prototype.forEach.call(document.querySelectorAll('.track-row'), function (row) {
      var play = row.querySelector('.track-play');
      var enqueue = row.querySelector('[aria-label^="Añadir a la cola:"]');
      if (play) {
        setIcon(play, guest ? 'plus-dark' : 'play');
        var queueMode = ritmoSnapshot.queueMode || 'requests';
        play.setAttribute('aria-label', (guest ?
          (queueMode === 'open' ? 'Añadir a la cola ' : 'Solicitar canción ') : 'Reproducir ') +
          (play.getAttribute('data-track-title') || 'canción'));
      }
      if (enqueue) enqueue.hidden = guest;
    });
    Array.prototype.forEach.call(document.querySelectorAll('#queue-items .queue-row button'), function (button) {
      button.disabled = guest;
    });
  }
  function handleRitmoChange(snapshot) {
    ritmoSnapshot = snapshot || { active: false, role: 'none', error: '' };
    if (!ritmoSnapshot.active) ritmoSearch = { query: '', songs: [], message: '' };
    updateRitmoBadge();
    refreshRitmoTrackActions();
    if (activeSection === 'ritmo' && currentRoute.type === 'section' &&
        currentRoute.section === 'ritmo') renderRitmo(ritmoSnapshot);
  }
  function updateRitmoBadge() {
    var tab = document.querySelector('.tab[data-section="ritmo"]');
    if (!tab) return;
    var pending = (ritmoSnapshot.invites || []).length;
    if (pending) tab.setAttribute('data-badge', String(pending));
    else tab.removeAttribute('data-badge');
  }

  function formatClock(value) {
    var seconds = Math.max(0, Math.floor(Number(value) || 0));
    return Math.floor(seconds / 60) + ':' + ('0' + (seconds % 60)).slice(-2);
  }

  // Anfitrión e invitados reproducen en local: la barra sigue a este reproductor.
  function updateRitmoProgress() {
    var bar = items.querySelector('.ritmo-progress');
    if (!bar) return;
    var playback = SonarisKVPlayer.getPlaybackState() || {};
    var track = SonarisKVPlayer.getCurrentTrack();
    var duration = Number(playback.durationSeconds) || Number(track && track.duration) || 0;
    var position = Number(playback.positionSeconds) || 0;
    bar.querySelector('.ritmo-progress-fill').style.width =
      (duration ? Math.min(100, position / duration * 100) : 0) + '%';
    bar.querySelector('.ritmo-progress-time').textContent =
      duration ? formatClock(position) + ' / ' + formatClock(duration) : '';
  }
  window.setInterval(updateRitmoProgress, 1000);

  var musicPanel = null;
  var socialRendered = '';

  // Aviso en la pestaña cuando hay solicitudes de amistad por responder.
  function updateSocialBadge() {
    var tab = document.querySelector('.tab[data-section="social"]');
    if (!tab) return;
    var pending = (socialSnapshot.users || []).filter(function (user) { return user.incomingRequest; }).length;
    if (pending) tab.setAttribute('data-badge', String(pending));
    else tab.removeAttribute('data-badge');
  }

  // lastSeen cambia cada pocos segundos aunque nada visible cambie.
  function socialSignature(snapshot) {
    return JSON.stringify(snapshot, function (key, value) { return key === 'lastSeen' ? undefined : value; });
  }

  function handleSocialChange(snapshot) {
    socialSnapshot = snapshot || { ready: false, hasProfile: false, users: [], error: '' };
    updateSocialBadge();
    if (activeSection === 'social' && currentRoute.type === 'section' &&
        currentRoute.section === 'social' &&
        socialSignature(socialSnapshot) !== socialRendered) renderSocial(socialSnapshot);
    else if (activeSection === 'ritmo' && currentRoute.type === 'section' &&
        currentRoute.section === 'ritmo' && ritmoSnapshot.role === 'host') {
      renderRitmo(ritmoSnapshot);
    }
  }
  function finishRestoring() {
    document.documentElement.classList.remove('is-restoring');
  }
  function enterConnectedLibrary(storageError) {
    finishRestoring();
    socialProfileSetup.hidden = true;
    connectForm.hidden = false;
    connectView.hidden = true;
    libraryView.hidden = false;
    appShell.classList.remove('is-connect-screen');
    setStatus('Conectado · ' + new URL(api.serverUrl).host +
      (storageError ? ' · No se guardó la sesión' : ''));
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.classList.toggle('is-active', tab.dataset.section === 'home');
    });
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.classList.toggle('is-active', tab.dataset.section === 'home');
    });
    SonarisScrollMemory.open(api.serverUrl, api.username);
    tabMemory.clear();
    activeSection = 'home';
    loadSection('home');
    updateProbeTargets();
    SonarisQuality.refresh(false);
    SonarisKVPlayer.restore(SonarisPlaybackStore.read(api.serverUrl, api.username), api);
    if (window.SonarisShell) window.SonarisShell.connected();
  }
  function updateProbeTargets() {
    if (api) SonarisQuality.setProbeTargets([api.serverUrl, SonarisListen.getEndpoint()]);
  }
  function isRememberSessionEnabled() {
    return rememberSessionButton.getAttribute('aria-pressed') === 'true';
  }
  function setRememberSessionEnabled(enabled) {
    rememberSessionButton.setAttribute('aria-pressed', String(enabled));
  }
  function applyLoginCredentials(credentials) {
    serverInput.value = credentials.serverUrl;
    usernameInput.value = credentials.username;
    passwordInput.value = '';
  }
  function logLoginStorageError(error) {
    if (error && window.console && typeof window.console.warn === 'function') {
      window.console.warn('No se pudo acceder al almacenamiento local de inicio de sesión.', error);
    }
  }
  function clearItems() {
    items.textContent = '';
    carouselUpdates = carouselUpdates.filter(function (update) {
      return document.documentElement.contains(update.row);
    });
  }
  function contentTarget(target) { return target || items; }
  function formatDuration(seconds) {
    seconds = Math.max(0, Math.floor(Number(seconds) || 0));
    return Math.floor(seconds / 60) + ':' + ('0' + (seconds % 60)).slice(-2);
  }
  function setCover(image, id, size, sourceUrl, fallbackId, refresh) {
    var coverIds = [];
    if (id) coverIds.push(String(id));
    if (fallbackId && coverIds.indexOf(String(fallbackId)) === -1) {
      coverIds.push(String(fallbackId));
    }
    var coverIndex = 0;
    var refreshed = false;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.hidden = false;
    image.classList.remove('cover-fallback');
    image.onload = function () { image.classList.remove('cover-fallback'); };
    image.onerror = function () {
      if (coverIndex < coverIds.length && api && typeof api.coverUrl === 'function' && !refreshed) {
        refreshed = true;
        image.src = api.coverUrl(coverIds[coverIndex], size, true);
        return;
      }
      coverIndex += 1;
      refreshed = false;
      if (coverIndex < coverIds.length && api && typeof api.coverUrl === 'function') {
        image.src = api.coverUrl(coverIds[coverIndex], size);
        return;
      }
      image.onerror = null;
      image.removeAttribute('src');
      image.classList.add('cover-fallback');
    };
    if (sourceUrl) {
      image.src = sourceUrl;
    } else if (coverIds.length && api) {
      image.src = api.coverUrl(coverIds[0], size, refresh);
    } else {
      image.removeAttribute('src');
      image.classList.add('cover-fallback');
    }
  }
  function clearDetail() {
    detailHeader.textContent = '';
    detailHeader.hidden = true;
    libraryHeading.classList.remove('is-in-card');
  }

  function logWelcomeGalleryError(source, error) {
    if (window.console && typeof window.console.warn === 'function') {
      window.console.warn('No se pudieron cargar imágenes para la intro desde ' + source + '.', error);
    }
  }

  function stopWelcomeGallery(clearImages) {
    if (welcomeGalleryTimer) window.clearTimeout(welcomeGalleryTimer);
    welcomeGalleryTimer = null;
    welcomeGalleryGeneration += 1;
    connectGalleryImages.forEach(function (image) {
      image.onload = null;
      image.onerror = null;
      if (clearImages) {
        image.classList.remove('is-active');
        image.removeAttribute('src');
      }
    });
    connectGalleryBackdrops.forEach(function (image) {
      image.onload = null;
      image.onerror = null;
      if (clearImages) {
        image.classList.remove('is-loaded');
        image.removeAttribute('src');
      }
    });
    if (clearImages) {
      connectGallery.hidden = true;
      connectView.classList.remove('has-connect-gallery');
      connectGalleryProgress.forEach(function (progress) {
        progress.classList.remove('is-running');
      });
      welcomeGalleryItems = [];
      welcomeGalleryOrder = [];
      welcomeGalleryOrderIndex = 0;
      welcomeGalleryActiveLayer = -1;
      welcomeGalleryCurrentKeys = [];
      connectGalleryGroups.forEach(function (group) {
        group.classList.remove('is-active');
      });
    }
  }

  function shuffleWelcomeGallery(avoidKeys) {
    var shuffled = welcomeGalleryItems.slice();
    for (var index = shuffled.length - 1; index > 0; index -= 1) {
      var swapIndex = Math.floor(Math.random() * (index + 1));
      var item = shuffled[index];
      shuffled[index] = shuffled[swapIndex];
      shuffled[swapIndex] = item;
    }
    var avoid = {};
    (avoidKeys || []).forEach(function (key) { avoid[key] = true; });
    var preferred = shuffled.filter(function (candidate) { return !avoid[candidate.key]; });
    var recentlyShown = shuffled.filter(function (candidate) { return avoid[candidate.key]; });
    welcomeGalleryOrder = preferred.concat(recentlyShown);
    welcomeGalleryOrderIndex = 0;
  }

  function loadLocalWelcomeGallery() {
    return window.fetch('assets/login-gallery/manifest.json').then(function (response) {
      if (!response.ok) throw new Error('No se pudo leer el manifiesto de imágenes local.');
      return response.json();
    }).then(function (manifest) {
      if (!manifest || !Array.isArray(manifest.images)) {
        throw new Error('El manifiesto local debe contener una lista "images".');
      }
      var seen = {};
      return manifest.images.map(function (filename) {
        if (typeof filename !== 'string') return null;
        filename = filename.trim();
        if (!filename || /[\/\\]/.test(filename) || filename === '.' || filename === '..' ||
            !/\.(jpe?g|png|webp)$/i.test(filename)) return null;
        var url = 'assets/login-gallery/' + encodeURIComponent(filename);
        if (seen[url]) return null;
        seen[url] = true;
        return { key: 'local:' + url, url: url };
      }).filter(Boolean);
    }).catch(function (error) {
      logWelcomeGalleryError('el manifiesto local', error);
      return [];
    });
  }

  function getWelcomeGalleryItems(activeApi) {
    function optionalRequest(request, source) {
      return request.catch(function (error) {
        logWelcomeGalleryError(source, error);
        return [];
      });
    }

    return Promise.all([
      optionalRequest(activeApi.getAlbumList('random'), 'Navidrome (álbumes)'),
      optionalRequest(activeApi.getArtists(), 'Navidrome (artistas)')
    ]).then(function (results) {
      var candidates = [];
      var seen = {};
      function addCandidate(id, sourceUrl) {
        if (!id && !sourceUrl) return;
        var key = sourceUrl ? 'url:' + sourceUrl : 'cover:' + id;
        if (seen[key]) return;
        seen[key] = true;
        candidates.push({
          key: key,
          url: sourceUrl || activeApi.coverUrl(id, 640)
        });
      }

      (results[0] || []).forEach(function (album) {
        addCandidate(album.coverArt || album.id, '');
      });
      var artists = [];
      (results[1] || []).forEach(function (group) {
        (group.artist || []).forEach(function (artist) {
          if (artist.artistImageUrl || artist.coverArt) artists.push(artist);
        });
      });
      sampleItems(artists, 12).forEach(function (artist) {
        addCandidate(artist.coverArt, artist.artistImageUrl || '');
      });
      return candidates;
    });
  }

  function startWelcomeGallery(candidates) {
    stopWelcomeGallery(true);
    welcomeGalleryItems = candidates.slice();
    shuffleWelcomeGallery([]);
    connectGalleryGroups.forEach(function (group) {
      group.classList.remove('is-active');
    });
    if (!welcomeGalleryOrder.length) return Promise.resolve(false);

    var generation = welcomeGalleryGeneration;
    return new Promise(function (resolve) {
      var firstFrameResolved = false;
      function showNextFrame() {
        if (generation !== welcomeGalleryGeneration) {
          if (!firstFrameResolved) resolve(false);
          return;
        }
        if (welcomeGalleryOrderIndex >= welcomeGalleryOrder.length) {
          shuffleWelcomeGallery(welcomeGalleryCurrentKeys);
        }
        var groupItems = welcomeGalleryOrder.slice(
          welcomeGalleryOrderIndex,
          welcomeGalleryOrderIndex + connectGalleryImages.length / connectGalleryGroups.length
        );
        welcomeGalleryOrderIndex += groupItems.length;
        if (!groupItems.length) {
          if (!firstFrameResolved) resolve(false);
          return;
        }
        var layer = welcomeGalleryActiveLayer === 0 ? 1 : 0;
        var group = connectGalleryGroups[layer];
        var backdrop = group.querySelector('.connect-gallery-backdrop');
        var images = Array.prototype.slice.call(group.querySelectorAll('.connect-gallery-image'));
        var completed = 0;
        var loadedItems = [];
        backdrop.classList.remove('is-loaded');
        backdrop.onload = null;
        backdrop.onerror = null;
        backdrop.removeAttribute('src');
        backdrop.onload = function () {
          if (generation === welcomeGalleryGeneration) backdrop.classList.add('is-loaded');
        };
        backdrop.onerror = function () {
          backdrop.onload = null;
          backdrop.onerror = null;
        };
        backdrop.src = groupItems[0].url;
        images.forEach(function (image) {
          image.hidden = true;
          image.onload = null;
          image.onerror = null;
          image.removeAttribute('src');
        });

        function discard(item) {
          welcomeGalleryItems = welcomeGalleryItems.filter(function (candidate) {
            return candidate.key !== item.key;
          });
          var removedBeforeCurrent = 0;
          welcomeGalleryOrder = welcomeGalleryOrder.filter(function (candidate, index) {
            if (candidate.key !== item.key) return true;
            if (index < welcomeGalleryOrderIndex) removedBeforeCurrent += 1;
            return false;
          });
          welcomeGalleryOrderIndex = Math.max(0, welcomeGalleryOrderIndex - removedBeforeCurrent);
        }

        function finishSlot(item, loaded) {
          completed += 1;
          if (loaded) loadedItems.push(item);
          if (completed !== groupItems.length) return;
          if (!loadedItems.length) {
            if (welcomeGalleryItems.length) showNextFrame();
            else if (!firstFrameResolved) resolve(false);
            return;
          }
          if (welcomeGalleryActiveLayer >= 0) {
            connectGalleryGroups[welcomeGalleryActiveLayer].classList.remove('is-active');
          }
          group.classList.add('is-active');
          connectGallery.hidden = false;
          connectView.classList.add('has-connect-gallery');
          welcomeGalleryActiveLayer = layer;
          welcomeGalleryCurrentKeys = loadedItems.map(function (item) { return item.key; });
          var progress = group.querySelector('.connect-gallery-progress span');
          progress.classList.remove('is-running');
          void progress.offsetWidth;
          progress.classList.add('is-running');
          if (!firstFrameResolved) {
            firstFrameResolved = true;
            resolve(true);
          }
          if (welcomeGalleryItems.length > loadedItems.length) {
            welcomeGalleryTimer = window.setTimeout(showNextFrame, 3000);
          }
        }

        groupItems.forEach(function (item, index) {
          var image = images[index];
          var frameHandled = false;
          image.onload = function () {
            if (generation !== welcomeGalleryGeneration || frameHandled) return;
            frameHandled = true;
            image.onload = null;
            image.onerror = null;
            image.hidden = false;
            finishSlot(item, true);
          };
          image.onerror = function () {
            if (generation !== welcomeGalleryGeneration || frameHandled) return;
            frameHandled = true;
            image.onload = null;
            image.onerror = null;
            discard(item);
            if (window.console && typeof window.console.warn === 'function') {
              window.console.warn('Se omitió una imagen de la galería que no se pudo cargar.');
            }
            finishSlot(item, false);
          };
          image.src = item.url;
          if (image.complete && image.naturalWidth) image.onload();
        });
      }
      showNextFrame();
    });
  }

  function albumCard(album, target, showReleaseDate) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'library-card';
    var image = document.createElement('img');
    image.className = 'cover';
    image.alt = '';
    image.loading = 'lazy';
    setCover(image, album.coverArt || album.id, 320, '', album.id);
    var name = document.createElement('span');
    name.className = 'card-title';
    name.textContent = album.name || 'Álbum sin título';
    var artist = document.createElement('span');
    artist.className = 'card-subtitle';
    artist.textContent = showReleaseDate ?
      SubsonicApi.albumReleaseDate(album) || album.artist || '' :
      album.artist || 'Artista desconocido';
    artist.hidden = !artist.textContent;
    button.appendChild(image);
    button.appendChild(name);
    button.appendChild(artist);
    button.addEventListener('click', function () { openAlbum(album); });
    contentTarget(target).appendChild(button);
  }

  function artistCard(artist, target) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'library-card artist-card';
    var image = document.createElement('img');
    image.className = 'artist-image';
    image.alt = '';
    image.loading = 'lazy';
    setCover(image, artist.coverArt, 300, artist.artistImageUrl);
    if (!artist.artistImageUrl && !artist.coverArt) {
      image.hidden = true;
      var placeholder = document.createElement('span');
      placeholder.className = 'artist-image-placeholder';
      placeholder.appendChild(createIcon('music-note'));
      button.appendChild(placeholder);
    }
    var name = document.createElement('span');
    name.className = 'card-title';
    name.textContent = artist.name || 'Artista sin nombre';
    var count = document.createElement('span');
    count.className = 'card-subtitle';
    count.textContent = artist.albumCount ? plural(artist.albumCount, 'álbum', 'álbumes') : 'Artista';
    if (!image.hidden) button.appendChild(image);
    button.appendChild(name);
    button.appendChild(count);
    button.addEventListener('click', function () { openArtist(artist); });
    contentTarget(target).appendChild(button);
  }

  // Barras de ecualizador: la canción que suena se reconoce de un vistazo (animadas al reproducir,
  // quietas en pausa).
  function equalizer() {
    var bars = document.createElement('span');
    bars.className = 'playing-eq';
    bars.setAttribute('aria-hidden', 'true');
    for (var index = 0; index < 3; index += 1) bars.appendChild(document.createElement('i'));
    return bars;
  }

  function markRow(row, isCurrent, isPlaying) {
    row.classList.toggle('is-playing', isCurrent);
    row.classList.toggle('is-paused', isCurrent && !isPlaying);
    if (isCurrent) row.setAttribute('aria-current', 'true');
    else row.removeAttribute('aria-current');
    var indicator = row.querySelector('.playing-indicator');
    if (indicator) indicator.hidden = !isCurrent;
  }

  // Marca la canción que suena en todas las listas abiertas (álbum, playlist, búsqueda…).
  function markPlayingRows(isPlaying) {
    var current = SonarisKVPlayer.getCurrentTrack();
    var id = current && current.id !== undefined && current.id !== null ? String(current.id) : '';
    if (typeof isPlaying !== 'boolean') isPlaying = Boolean(SonarisKVPlayer.getPlaybackState().isPlaying);
    Array.prototype.forEach.call(document.querySelectorAll('.track-row'), function (row) {
      markRow(row, Boolean(id) && row.getAttribute('data-track-id') === id, isPlaying);
    });
  }

  function trackRow(track, fallbackArtist, contextTracks, index, playlist, target, fallbackArtistId, playAction) {
    var row = document.createElement('div');
    row.className = 'track-row' + (contextTracks ? ' playlist-track-row' : '');
    row.setAttribute('data-track-id', track.id || '');
    var currentTrack = SonarisKVPlayer.getCurrentTrack();
    var indicator = document.createElement('span');
    indicator.className = 'playing-indicator';
    indicator.appendChild(equalizer());
    row.appendChild(indicator);
    markRow(row, Boolean(currentTrack) && String(currentTrack.id) === String(track.id),
      Boolean(SonarisKVPlayer.getPlaybackState().isPlaying));
    var position = document.createElement('span');
    position.className = 'track-number';
    position.textContent = String(index === undefined ? '' : index + 1);
    row.appendChild(position);
    var image = document.createElement('img');
    image.className = 'track-cover';
    setCover(image, track.coverArt || track.albumId, 96);
    row.appendChild(image);
    var card = document.createElement('div');
    card.className = 'track-information';
    var name = document.createElement('button');
    name.type = 'button';
    name.className = 'card-title track-title-link';
    name.textContent = track.title || 'Canción sin título';
    name.setAttribute('aria-label', (isRitmoGuest() ? 'Sugerir ' : 'Reproducir ') +
      (track.title || 'canción'));
    var playSelectedTrack = function () {
      if (playAction) playAction();
      else queueTracksOrSuggest(contextTracks || [track], index || 0, true, name);
    };
    name.addEventListener('click', playSelectedTrack);
    card.appendChild(name);
    var artistName = track.artist || fallbackArtist || '';
    var artistId = track.artistId || fallbackArtistId;
    var artistLink = document.createElement(artistId ? 'button' : 'span');
    artistLink.className = 'card-subtitle track-artist' + (artistId ? ' context-inline-link' : '');
    artistLink.textContent = artistName;
    if (artistId) {
      artistLink.type = 'button';
      artistLink.addEventListener('click', function () {
        openArtist({ id: artistId, name: artistName });
      });
    }
    card.appendChild(artistLink);
    var albumName = track.album || '';
    var albumLink = document.createElement(track.albumId ? 'button' : 'span');
    albumLink.className = 'track-album' + (track.albumId ? ' context-inline-link' : '');
    albumLink.textContent = albumName;
    if (track.albumId) {
      albumLink.type = 'button';
      albumLink.addEventListener('click', function () {
        openAlbum({
          id: track.albumId,
          name: albumName,
          artist: artistName,
          artistId: artistId,
          coverArt: track.coverArt
        });
      });
    }
    if (albumName || track.albumId) card.appendChild(albumLink);
    row.appendChild(card);

    var play = document.createElement('button');
    play.type = 'button';
    play.className = 'track-play';
    setIcon(play, isRitmoGuest() ? 'plus-dark' : 'play');
    play.setAttribute('data-track-title', track.title || 'canción');
    play.setAttribute('aria-label', (isRitmoGuest() ? 'Sugerir ' : 'Reproducir ') +
      (track.title || 'canción'));
    play.addEventListener('click', playSelectedTrack);
    row.appendChild(play);

    var playNext = document.createElement('button');
    playNext.type = 'button';
    playNext.className = 'track-queue track-play-next';
    setIcon(playNext, 'play-next');
    playNext.setAttribute('aria-label', 'Reproducir a continuación: ' + (track.title || 'canción'));
    playNext.title = 'Reproducir a continuación';
    // Un invitado de Ritmo no decide el orden: solo puede sugerir.
    playNext.hidden = isRitmoGuest();
    playNext.addEventListener('click', function () {
      if (isRitmoGuest()) return;
      // Con el reproductor parado no hay barra ni cola a la vista: se reproduce ya.
      if (window.SonarisConnect && window.SonarisConnect.enqueue &&
          window.SonarisConnect.enqueue(track, 'prepend')) return;
      if (!SonarisKVPlayer.getCurrentTrack()) {
        SonarisKVPlayer.playQueue([track], api, 0);
        return;
      }
      SonarisKVPlayer.insertNext(track);
      setMessage('Sonará a continuación');
    });
    row.appendChild(playNext);

    var enqueue = document.createElement('button');
    enqueue.type = 'button';
    enqueue.className = 'track-queue';
    setIcon(enqueue, 'plus');
    enqueue.setAttribute('aria-label', 'Añadir a la cola: ' + (track.title || 'canción'));
    enqueue.hidden = isRitmoGuest();
    enqueue.addEventListener('click', function () {
      if (isRitmoGuest()) {
        queueTracksOrSuggest([track], 0, true, enqueue);
        return;
      }
      if (window.SonarisConnect && window.SonarisConnect.enqueue &&
          window.SonarisConnect.enqueue(track, 'append')) return;
      if (!SonarisKVPlayer.getCurrentTrack()) {
        SonarisKVPlayer.playQueue([track], api, 0);
        return;
      }
      SonarisKVPlayer.addToQueue(track);
      setMessage('Añadida a la cola');
    });
    row.appendChild(enqueue);

    var addToPlaylist = document.createElement('button');
    addToPlaylist.type = 'button';
    addToPlaylist.className = 'track-queue track-add-playlist';
    var addToPlaylistIcon = createIcon('add-to-playlist');
    addToPlaylist.appendChild(addToPlaylistIcon);
    addToPlaylist.setAttribute('aria-label', 'Añadir a una playlist: ' + (track.title || 'canción'));
    addToPlaylist.addEventListener('click', function () { openPlaylistPicker(track); });
    row.appendChild(addToPlaylist);

    var favorite = document.createElement('button');
    var isStarred = Boolean(track.starred);
    function updateFavoriteButton() {
      favorite.className = 'track-favorite' + (isStarred ? ' is-active' : '');
      setIcon(favorite, isStarred ? 'heart-filled' : 'heart');
      favorite.setAttribute('aria-label', (isStarred ? 'Quitar de' : 'Añadir a') + ' favoritos: ' +
        (track.title || 'canción'));
      favorite.setAttribute('aria-pressed', String(isStarred));
    }
    favorite.type = 'button';
    updateFavoriteButton();
    favorite.addEventListener('click', function () {
      favorite.disabled = true;
      api.setStarred(track.id, !isStarred).then(function () {
        isStarred = !isStarred;
        track.starred = isStarred ? new Date().toISOString() : null;
        updateFavoriteButton();
        setMessage(isStarred ? 'Añadida a favoritos' : 'Quitada de favoritos');
        if (!isStarred && activeSection === 'playlists') {
          row.remove();
          playlistsView.refresh();
        }
      }).catch(showError).then(function () {
        favorite.disabled = false;
      });
    });
    row.appendChild(favorite);

    if (isOwnedPlaylist(playlist)) {
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'track-queue track-remove';
      setIcon(remove, 'remove');
      remove.setAttribute('aria-label', 'Quitar de la playlist: ' + (track.title || 'canción'));
      remove.addEventListener('click', function () {
        if (remove.disabled) return;
        remove.disabled = true;
        removeFromPlaylist(playlist.id, track.id, index).catch(function (error) {
          remove.disabled = false;
          showError(error);
        });
      });
      row.appendChild(remove);
    }

    var more = document.createElement('button');
    more.type = 'button';
    more.className = 'track-more';
    more.textContent = '⋯';
    more.setAttribute('aria-label', 'Más opciones: ' + (track.title || 'canción'));
    more.addEventListener('click', function () {
      if (window.SonarisShell) window.SonarisShell.trackActions(row, track);
    });
    row.appendChild(more);

    if (track.duration) {
      var duration = document.createElement('span');
      duration.className = 'track-duration';
      duration.textContent = formatDuration(track.duration);
      row.appendChild(duration);
    }
    contentTarget(target).appendChild(row);
  }

  // Los puestos de la pantalla pueden estar atrasados: se busca la canción en la lista actual.
  function removeFromPlaylist(playlistId, songId, index) {
    var result = removalChain.then(function () {
      return api.getPlaylist(playlistId).then(function (current) {
        var target = -1;
        current.entry.forEach(function (entry, position) {
          if (String(entry.id) === String(songId) &&
              (target < 0 || Math.abs(position - index) < Math.abs(target - index))) target = position;
        });
        if (target < 0) return null;
        return api.updatePlaylist(playlistId, { songIndexesToRemove: [target] });
      }).then(function () {
        if (currentRoute.type === 'playlist' && String(currentRoute.id) === String(playlistId)) {
          openPlaylist(playlistId);
        }
      });
    });
    removalChain = result.catch(function () {});
    return result;
  }

  function homeFavoriteItem(name, coverId, target, play, label) {
    var item = document.createElement('div');
    item.className = 'home-favorite-item';
    var cover = document.createElement('img');
    cover.className = 'home-favorite-item-cover';
    setCover(cover, coverId, 160);
    var title = document.createElement('span');
    title.className = 'home-favorite-item-title';
    title.textContent = name;
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'track-play home-favorite-play';
    setIcon(button, 'play');
    button.setAttribute('aria-label', label);
    button.addEventListener('click', play);
    item.appendChild(cover);
    item.appendChild(title);
    item.appendChild(button);
    target.appendChild(item);
  }

  function favoriteSongCard(track, tracks, index, target) {
    var name = track.title || 'Canción sin título';
    homeFavoriteItem(name, track.coverArt || track.albumId, target, function () {
      queueTracksOrSuggest(tracks, index, true);
    }, 'Reproducir ' + name);
  }

  function favoriteAlbumCard(album, target) {
    var name = album.name || 'Álbum sin título';
    homeFavoriteItem(name, album.coverArt || album.id, target, function () {
      api.getAlbum(album.id).then(function (details) {
        var tracks = details.song || details.entry || [];
        if (!Array.isArray(tracks)) tracks = tracks ? [tracks] : [];
        if (!tracks.length) {
          setMessage('Este álbum no contiene canciones.');
          return;
        }
        queueTracksOrSuggest(tracks, 0, false);
      }).catch(showError);
    }, 'Reproducir álbum ' + name);
  }

  function renderDetail(heading, imageId, description, actions, beforeHeading) {
    clearDetail();
    detailHeader.className = 'detail-header';
    var image = document.createElement('img');
    image.className = 'detail-cover';
    setCover(image, imageId, 500, null, null, heading === 'PLAYLIST');
    var copy = document.createElement('div');
    copy.className = 'detail-copy';
    var label = document.createElement('p');
    label.className = 'eyebrow';
    label.textContent = heading;
    var text = document.createElement('p');
    text.className = 'detail-description';
    text.textContent = description || '';
    // En álbumes, listas y artistas el nombre va dentro de la tarjeta, no encima.
    var named = heading === 'ÁLBUM' || heading === 'PLAYLIST' || heading === 'ARTISTA';
    if (named) {
      var name = document.createElement('h2');
      name.className = 'detail-name';
      name.textContent = title.textContent;
      copy.appendChild(label);
      copy.appendChild(name);
      libraryHeading.classList.add('is-in-card');
    }
    (beforeHeading || []).forEach(function (action) { copy.appendChild(action); });
    if (!named) copy.appendChild(label);
    copy.appendChild(text);
    actions.forEach(function (action) { copy.appendChild(action); });
    detailHeader.appendChild(image);
    detailHeader.appendChild(copy);
    detailHeader.hidden = false;
  }

  function shufflePlayButton(tracks) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'detail-action detail-secondary';
    setIconText(button, 'shuffle', 'Aleatorio', 'button-icon');
    button.disabled = !tracks.length;
    button.addEventListener('click', function () {
      if (isRitmoGuest()) {
        queueTracksOrSuggest(tracks, 0, false);
        return;
      }
      SonarisKVPlayer.playShuffledQueue(tracks, api);
    });
    return button;
  }

  function albumFavoriteButton(album) {
    var button = document.createElement('button');
    var starred = Boolean(album.starred);
    function update() {
      button.className = 'detail-action detail-secondary album-favorite' + (starred ? ' is-active' : '');
      setIconText(button, starred ? 'heart-filled' : 'heart',
        starred ? 'En favoritos' : 'Añadir a favoritos', 'button-icon');
      button.setAttribute('aria-pressed', String(starred));
    }
    button.type = 'button';
    update();
    button.addEventListener('click', function () {
      button.disabled = true;
      api.setAlbumStarred(album.id, !starred).then(function () {
        starred = !starred;
        album.starred = starred ? new Date().toISOString() : null;
        update();
        setMessage(starred ? 'Álbum añadido a favoritos' : 'Álbum quitado de favoritos');
      }).catch(showError).then(function () {
        button.disabled = false;
      });
    });
    return button;
  }

  function playlistToolButtons(playlist, tracks) {
    var options = {
      api: api, playlist: playlist, tracks: tracks, setCover: setCover,
      onChanged: function () {
        if (currentRoute.type === 'playlist' && currentRoute.id === playlist.id) openPlaylist(playlist.id, false);
      }
    };
    function tool(label, run) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'detail-action';
      button.textContent = label;
      button.addEventListener('click', function () { run(options); });
      return button;
    }
    var order = tool('Ordenar', SonarisPlaylistTools.reorder);
    order.disabled = tracks.length < 2;
    return [tool('Añadir canciones', SonarisPlaylistTools.addSongs), order];
  }

  function showTracks(album, playlist) {
    libraryHeading.hidden = false;
    libraryHeading.classList.remove('is-section');
    clearItems();
    items.classList.remove('is-home');
    items.classList.add('is-list');
    items.classList.remove('is-now-playing');
    items.classList.remove('is-search-results');
    title.textContent = album.name || 'Canciones';
    backButton.hidden = false;
    var tracks = album.song || album.entry || [];
    if (!Array.isArray(tracks)) tracks = [tracks];
    var totalDuration = tracks.reduce(function (total, track) { return total + (Number(track.duration) || 0); }, 0);
    if (playlist) {
      activePlaylist = playlist;
      var playAll = document.createElement('button');
      playAll.type = 'button';
      playAll.className = 'primary-button detail-action';
      setIconText(playAll, 'play', 'Reproducir playlist', 'button-icon');
      playAll.disabled = !tracks.length;
      playAll.addEventListener('click', function () { queueTracksOrSuggest(tracks, 0, false); });
      var actions = [playAll, shufflePlayButton(tracks)];
      if (isOwnedPlaylist(playlist)) {
        // Una playlist inteligente la rellena Navidrome: no se toca a mano.
        if (!playlist.readonly) actions = actions.concat(playlistToolButtons(playlist, tracks));
        var rename = document.createElement('button');
        rename.type = 'button';
        rename.className = 'detail-action';
        rename.textContent = 'Editar';
        rename.addEventListener('click', function () { renamePlaylist(playlist); });
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'detail-action';
        remove.textContent = 'Eliminar playlist';
        remove.addEventListener('click', function () { deletePlaylist(playlist); });
        actions.push(rename, remove);
      }
      if (codes) codes.add(actions, 'p', playlist);
      renderDetail('PLAYLIST', playlist.coverArt || (tracks[0] && (tracks[0].coverArt || tracks[0].albumId)),
        (playlist.description || playlist.comment || '') + (playlist.description || playlist.comment ? ' · ' : '') +
        plural(tracks.length, 'canción', 'canciones') + ' · ' + SonarisPlaylistsView.duration(totalDuration), actions);
    } else {
      var playAlbum = document.createElement('button');
      playAlbum.type = 'button';
      playAlbum.className = 'primary-button detail-action';
      setIconText(playAlbum, 'play', 'Reproducir álbum', 'button-icon');
      playAlbum.addEventListener('click', function () { queueTracksOrSuggest(tracks, 0, false); });
      var albumArtist = null;
      if (album.artistId) {
        albumArtist = document.createElement('button');
        albumArtist.type = 'button';
        albumArtist.className = 'context-inline-link album-artist-link';
        albumArtist.textContent = album.artist || 'Ver artista';
        albumArtist.addEventListener('click', function () {
          openArtist({ id: album.artistId, name: album.artist });
        });
      }
      renderDetail('ÁLBUM', album.coverArt || album.id,
        plural(tracks.length, 'canción', 'canciones') + ' · ' + formatDuration(totalDuration),
        [playAlbum, shufflePlayButton(tracks)].concat(album.id ? [albumFavoriteButton(album)] : []),
        albumArtist ? [albumArtist] : []);
      if (codes) codes.add(detailHeader.querySelector('.detail-copy'), 'a', album);
    }
    setMessage(plural(tracks.length, 'canción', 'canciones') + ' · ' + (playlist ? SonarisPlaylistsView.duration(totalDuration) : formatDuration(totalDuration)));
    tracks.forEach(function (track, index) {
      trackRow(track, album.artist, tracks, index, playlist, items, album.artistId);
    });
    if (!tracks.length) setMessage('Esta ' + (playlist ? 'playlist' : 'álbum') + ' no contiene canciones.');
    var firstAction = detailHeader.querySelector('.detail-action');
    if (firstAction) firstAction.focus();
    else if (!tracks.length) backButton.focus();
  }

  // La misma pantalla (o una búsqueda tras otra) no se apila: «Atrás» sale de ella.
  function sameRoute(a, b) {
    if (a.type !== b.type) return false;
    if (a.type === 'album') return String(a.album.id) === String(b.album.id);
    if (a.type === 'artist') return String(a.artist.id) === String(b.artist.id);
    if (a.type === 'playlist') return String(a.id) === String(b.id);
    if (a.type === 'genre') return a.genre === b.genre;
    return a.type === 'search';
  }

  // route.undo existe mientras la pantalla nueva no ha llegado a verse.
  function enterRoute(route, pushHistory) {
    if (currentRoute.undo) currentRoute.undo();
    var previous = currentRoute;
    if (pushHistory !== false && !sameRoute(previous, route)) {
      routeHistory.push(previous);
      route.undo = function () {
        routeHistory.pop();
        currentRoute = previous;
        delete route.undo;
      };
    }
    currentRoute = route;
    return route;
  }

  // Si no carga, se sigue donde se estaba y se puede volver a intentar.
  function failRoute(route, error) {
    if (route.undo) route.undo();
    else route.failed = true;
    showError(error);
  }

  function openAlbum(album, pushHistory, verified) {
    if (!verified && currentRoute.type === 'album' && !currentRoute.failed && currentRoute.album.id !== undefined &&
        String(currentRoute.album.id) === String(album.id)) return;
    stopHomeFeatureRotation();
    SonarisScrollMemory.leave();
    var route = enterRoute({ type: 'album', album: album }, pushHistory);
    activePlaylist = null;
    var generation = ++navigationGeneration;
    setMessage('Cargando canciones…');
    (verified ? Promise.resolve(verified) : api.getAlbum(album.id)).then(function (details) {
      if (generation !== navigationGeneration) return;
      delete route.undo;
      showTracks(details);
      SonarisScrollMemory.enter('album:' + album.id);
    }).catch(function (error) {
      if (generation === navigationGeneration) failRoute(route, error);
    });
  }

  function openPlaylist(id, pushHistory, verified) {
    stopHomeFeatureRotation();
    SonarisScrollMemory.leave();
    var openedFromList = currentRoute.type === 'section' && currentRoute.section === 'playlists';
    var route = enterRoute({ type: 'playlist', id: id }, pushHistory);
    var generation = ++navigationGeneration;
    returnPlaylistId = openedFromList ? id : null;
    setMessage('Cargando canciones…');
    (verified ? Promise.resolve(verified) : api.getPlaylist(id)).then(function (playlist) {
      if (generation !== navigationGeneration) return;
      delete route.undo;
      showTracks(playlist, playlist);
      SonarisScrollMemory.enter('playlist:' + id);
    }).catch(function (error) {
      if (generation === navigationGeneration) failRoute(route, error);
    });
  }

  function showArtist(artist) {
    libraryHeading.hidden = false;
    libraryHeading.classList.remove('is-section');
    clearItems();
    items.classList.remove('is-home');
    items.classList.remove('is-list');
    items.classList.remove('is-now-playing');
    items.classList.remove('is-search-results');
    title.textContent = artist.name || 'Artista';
    backButton.hidden = false;
    var albums = artist.album || [];
    var description = plural(albums.length, 'lanzamiento', 'lanzamientos');
    renderDetail('ARTISTA', artist.coverArt, description, []);
    if (codes) codes.add(detailHeader.querySelector('.detail-copy'), 'r', artist);
    if (!albums.length) {
      setMessage('No se encontraron lanzamientos para este artista.');
      return;
    }
    var discographyHeading = document.createElement('h2');
    discographyHeading.className = 'artist-discography-heading';
    discographyHeading.textContent = 'Discografía';
    items.appendChild(discographyHeading);

    var releases = SubsonicApi.groupArtistReleases(albums);
    function renderReleaseGroup(label, group) {
      if (!group.length) return;
      var heading = document.createElement('h3');
      heading.className = 'artist-release-heading';
      heading.textContent = label;
      items.appendChild(heading);
      group.forEach(function (album) { albumCard(album, items, true); });
    }
    renderReleaseGroup('Álbumes', releases.albums);
    renderReleaseGroup('EP', releases.eps);
    renderReleaseGroup('Singles', releases.singles);
    setMessage('Discografía · ' + plural(albums.length, 'lanzamiento', 'lanzamientos'));
    var firstAlbum = items.querySelector('.library-card');
    if (firstAlbum) firstAlbum.focus();
  }

  function updateArtistInfo(artist, info) {
    if (!info) return;
    var artistImage = detailHeader.querySelector('.detail-cover');
    if (info.artistImageUrl && artistImage) {
      setCover(artistImage, artist.coverArt, 500, info.artistImageUrl);
      artistImage.classList.add('artist-detail-image');
    }
    var biography = info.biography || '';
    var description = plural((artist.album || []).length, 'lanzamiento', 'lanzamientos');
    if (biography) description += ' · ' + biography;
    detailHeader.querySelector('.detail-description').textContent = description;
  }

  function openArtist(artist, pushHistory, verified) {
    stopHomeFeatureRotation();
    SonarisScrollMemory.leave();
    var route = enterRoute({ type: 'artist', artist: artist }, pushHistory);
    var generation = ++navigationGeneration;
    setMessage('Cargando discografía…');
    (verified ? Promise.resolve(verified) : api.getArtist(artist.id)).then(function (details) {
      if (generation !== navigationGeneration) return;
      delete route.undo;
      showArtist(details);
      SonarisScrollMemory.enter('artist:' + artist.id);
      api.getArtistInfo(artist.id).then(function (info) {
        if (generation === navigationGeneration) updateArtistInfo(details, info);
      }).catch(function () {
        if (generation === navigationGeneration) {
          setMessage('Discografía cargada. La información adicional no está disponible.');
        }
      });
    }).catch(function (error) {
      if (generation === navigationGeneration) failRoute(route, error);
    });
  }

  function navigateBack() {
    var route = routeHistory.pop();
    if (!route) {
      loadSection('home');
      return;
    }
    if (route.type === 'section') {
      document.querySelectorAll('.tab').forEach(function (tab) {
        tab.classList.toggle('is-active', tab.dataset.section === route.section);
      });
      currentRoute = route;
      loadSection(route.section, true);
    } else {
      openRoute(route);
    }
  }

  function playlistCard(playlist, target, compact, readOnly) {
    if (compact) {
      var shortcut = document.createElement('button');
      shortcut.type = 'button';
      shortcut.className = 'library-card playlist-shortcut';
      var shortcutCover = document.createElement('img');
      shortcutCover.className = 'cover';
      setCover(shortcutCover, playlist.coverArt, 300);
      var shortcutName = document.createElement('span');
      shortcutName.className = 'card-title';
      shortcutName.textContent = playlist.name || 'Playlist sin nombre';
      var shortcutCount = document.createElement('span');
      shortcutCount.className = 'card-subtitle';
      shortcutCount.textContent = plural(playlist.songCount || 0, 'canción', 'canciones');
      shortcut.appendChild(shortcutCover);
      shortcut.appendChild(shortcutName);
      shortcut.appendChild(shortcutCount);
      shortcut.addEventListener('click', function () { openPlaylist(playlist.id); });
      contentTarget(target).appendChild(shortcut);
      return;
    }
    var card = document.createElement('article');
    card.className = 'library-card playlist-card' + (readOnly ? ' playlist-card-readonly' : '');
    var image = document.createElement('img');
    image.className = 'cover';
    setCover(image, playlist.coverArt, 300);
    var open = document.createElement('button');
    open.type = 'button';
    open.className = 'playlist-open library-card';
    open.setAttribute('data-playlist-id', playlist.id);
    var name = document.createElement('span');
    name.className = 'card-title';
    name.textContent = playlist.name || 'Playlist sin nombre';
    var summary = document.createElement('span');
    summary.className = 'card-subtitle';
    summary.textContent = plural(playlist.songCount || 0, 'canción', 'canciones') +
      (readOnly && playlist.owner ? ' · ' + playlist.owner : '');
    open.appendChild(image);
    open.appendChild(name);
    open.appendChild(summary);
    open.addEventListener('click', function () { openPlaylist(playlist.id); });
    card.appendChild(open);
    var actions = document.createElement('div');
    actions.className = 'playlist-card-actions';
    function addAction(className, icon, label, run) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = className;
      setIcon(button, icon);
      button.title = label;
      button.setAttribute('aria-label', label + ' ' + (playlist.name || 'playlist'));
      button.addEventListener('click', run);
      actions.appendChild(button);
      return button;
    }
    var play = addAction('playlist-quick playlist-quick-play', 'play', 'Reproducir', function () {
      var generation = navigationGeneration;
      play.disabled = true;
      api.getPlaylist(playlist.id).then(function (full) {
        var tracks = [].concat(full.entry || full.song || []);
        // Si ya se cambió de vista, no arrancar música por sorpresa.
        if (generation === navigationGeneration && tracks.length) queueTracksOrSuggest(tracks, 0, false);
      }).catch(function (error) {
        showToast('No se pudo reproducir la playlist: ' + error.message);
      }).then(function () { play.disabled = false; });
    });
    play.disabled = !playlist.songCount;
    if (!readOnly && isOwnedPlaylist(playlist)) {
      addAction('playlist-manage playlist-quick', 'edit', 'Editar', function () { renamePlaylist(playlist); });
      addAction('playlist-manage playlist-quick', 'trash', 'Eliminar', function () { deletePlaylist(playlist); });
    }
    card.appendChild(actions);
    contentTarget(target).appendChild(card);
  }

  function addCarouselControls(row, heading, label) {
    row.id = 'carousel-row-' + (++carouselId);
    row.setAttribute('tabindex', '0');
    row.setAttribute('aria-label', label);

    var controls = document.createElement('div');
    controls.className = 'carousel-controls';
    controls.setAttribute('aria-label', 'Desplazar ' + label);
    var previous = document.createElement('button');
    previous.type = 'button';
    previous.className = 'carousel-arrow';
    setIcon(previous, 'chevron-left');
    previous.setAttribute('aria-label', 'Desplazar ' + label + ' a la izquierda');
    previous.setAttribute('aria-controls', row.id);
    var next = document.createElement('button');
    next.type = 'button';
    next.className = 'carousel-arrow';
    setIcon(next, 'chevron-right');
    next.setAttribute('aria-label', 'Desplazar ' + label + ' a la derecha');
    next.setAttribute('aria-controls', row.id);
    controls.appendChild(previous);
    controls.appendChild(next);
    heading.appendChild(controls);

    function update() {
      var hasOverflow = row.scrollWidth > row.clientWidth + 2;
      controls.hidden = !hasOverflow;
      row.setAttribute('tabindex', hasOverflow ? '0' : '-1');
      previous.disabled = !hasOverflow || row.scrollLeft <= 1;
      next.disabled = !hasOverflow ||
        row.scrollLeft + row.clientWidth >= row.scrollWidth - 1;
    }
    update.row = row;
    carouselUpdates.push(update);

    function scroll(direction) {
      var distance = Math.max(row.clientWidth * .8, 160) * direction;
      row.scrollLeft += distance;
    }

    previous.addEventListener('click', function () { scroll(-1); });
    next.addEventListener('click', function () { scroll(1); });
    row.addEventListener('scroll', update);
    if (typeof MutationObserver === 'function') {
      new MutationObserver(update).observe(row, { childList: true });
    }
    if (typeof ResizeObserver === 'function') new ResizeObserver(update).observe(row);
    window.setTimeout(update, 0);
    return update;
  }

  window.addEventListener('resize', function () {
    carouselUpdates = carouselUpdates.filter(function (update) {
      if (!document.documentElement.contains(update.row)) return false;
      update();
      return true;
    });
  });

  function homeSection(label, destination, key) {
    var section = document.createElement('section');
    section.className = 'home-section';
    section.setAttribute('data-home-section', key || label.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
    var heading = document.createElement('div');
    heading.className = 'home-section-heading';
    var title = document.createElement('h2');
    title.textContent = label;
    heading.appendChild(title);
    var actions = document.createElement('div');
    actions.className = 'home-heading-actions';
    if (destination) {
      var viewAll = document.createElement('button');
      viewAll.type = 'button';
      viewAll.className = 'home-view-all';
      viewAll.textContent = 'Ver todos';
      viewAll.addEventListener('click', function () {
        document.querySelectorAll('.tab').forEach(function (tab) {
          tab.classList.toggle('is-active', tab.dataset.section === destination);
          if (tab.dataset.section === destination) tab.focus();
        });
        loadSection(destination);
      });
      actions.appendChild(viewAll);
    }
    heading.appendChild(actions);
    var row = document.createElement('div');
    row.className = 'home-row';
    addCarouselControls(row, actions, label);
    section.appendChild(heading);
    section.appendChild(row);
    items.appendChild(section);
    return row;
  }

  function stopHomeFeatureRotation() {
    if (homeFeatureTimer) window.clearInterval(homeFeatureTimer);
    homeFeatureTimer = null;
  }

  function renderHomeFeature(albums) {
    stopHomeFeatureRotation();
    if (!albums.length) return;
    var feature = document.createElement('section');
    feature.className = 'home-feature';
    feature.setAttribute('aria-label', 'Carrusel de álbumes destacados');
    var slides = [];
    var thumbButtons = [];
    var pager = document.createElement('div');
    pager.className = 'home-feature-pager';
    pager.setAttribute('role', 'group');
    pager.setAttribute('aria-label', 'Elegir álbum destacado');

    function applyFeaturePalette(image, slide) {
      if (!image.complete || !image.naturalWidth) return;
      var canvas = document.createElement('canvas');
      canvas.width = 24;
      canvas.height = 24;
      var context = canvas.getContext('2d');
      if (!context) return;

      try {
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        var pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        var red = 0, green = 0, blue = 0, totalWeight = 0;
        for (var pixel = 0; pixel < pixels.length; pixel += 4) {
          var r = pixels[pixel], g = pixels[pixel + 1], b = pixels[pixel + 2];
          var brightness = (r + g + b) / 3;
          var saturation = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
          var weight = 0.35 + saturation * 1.8;
          if (brightness < 32) weight *= 0.45;
          if (brightness > 238) weight *= 0.55;
          red += r * weight;
          green += g * weight;
          blue += b * weight;
          totalWeight += weight;
        }
        if (!totalWeight) return;
        slide.style.setProperty('--feature-rgb', [
          Math.round(red / totalWeight),
          Math.round(green / totalWeight),
          Math.round(blue / totalWeight)
        ].join(', '));
      } catch (error) {
        if (window.console && typeof window.console.warn === 'function') {
          window.console.warn('No se pudo extraer el color de la portada destacada.', error);
        }
      }
    }

    albums.slice(0, 10).forEach(function (album, index) {
      var slide = document.createElement('div');
      slide.className = 'home-feature-slide' + (index === 0 ? ' is-active' : '');
      slide.setAttribute('aria-hidden', String(index !== 0));
      var cover = document.createElement('img');
      cover.className = 'home-feature-cover';
      cover.alt = '';
      cover.crossOrigin = 'anonymous';
      setCover(cover, album.coverArt || album.id, 640);
      cover.addEventListener('load', function () { applyFeaturePalette(cover, slide); });
      if (cover.complete && cover.naturalWidth) applyFeaturePalette(cover, slide);
      cover.loading = 'eager';
      var copy = document.createElement('div');
      copy.className = 'home-feature-copy';
      var eyebrow = document.createElement('p');
      eyebrow.className = 'home-feature-eyebrow';
      eyebrow.textContent = 'ÁLBUM DESTACADO';
      var name = document.createElement('h2');
      name.textContent = album.name || 'Álbum destacado';
      var artist = document.createElement('p');
      artist.className = 'home-feature-artist';
      artist.textContent = album.artist || 'Artista no disponible';
      var detail = document.createElement('p');
      detail.className = 'home-feature-detail';
      detail.textContent = album.songCount ? plural(album.songCount, 'canción', 'canciones') : 'De tu biblioteca';
      var action = document.createElement('button');
      action.type = 'button';
      action.className = 'home-feature-action';
      action.textContent = 'Abrir álbum';
      action.setAttribute('aria-label', 'Abrir álbum ' + (album.name || 'destacado'));
      action.tabIndex = index === 0 ? 0 : -1;
      action.addEventListener('click', function () { openAlbum(album); });
      copy.appendChild(eyebrow);
      copy.appendChild(name);
      copy.appendChild(artist);
      copy.appendChild(detail);
      copy.appendChild(action);
      slide.appendChild(cover);
      slide.appendChild(copy);
      feature.appendChild(slide);
      slides.push(slide);
    });

    function showSlide(index) {
      slides.forEach(function (slide, slideIndex) {
        var active = slideIndex === index;
        slide.classList.toggle('is-active', active);
        slide.setAttribute('aria-hidden', String(!active));
        slide.querySelector('.home-feature-action').tabIndex = active ? 0 : -1;
      });
      thumbButtons.forEach(function (button, buttonIndex) {
        var active = buttonIndex === index;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }

    albums.slice(0, 10).forEach(function (album, index) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'home-feature-thumb';
      button.setAttribute('aria-label', 'Mostrar álbum ' + (album.name || 'destacado'));
      button.setAttribute('aria-pressed', String(index === 0));
      var image = document.createElement('img');
      image.alt = '';
      setCover(image, album.coverArt || album.id, 96);
      image.loading = 'eager';
      button.appendChild(image);
      button.addEventListener('click', function () {
        activeIndex = index;
        showSlide(activeIndex);
        startRotation();
      });
      thumbButtons.push(button);
      pager.appendChild(button);
    });

    var activeIndex = 0;
    function startRotation() {
      stopHomeFeatureRotation();
      if (slides.length < 2) return;
      homeFeatureTimer = window.setInterval(function () {
        if (slides[activeIndex].querySelector('.home-feature-action') === document.activeElement) return;
        activeIndex = (activeIndex + 1) % slides.length;
        showSlide(activeIndex);
      }, 3500);
    }

    showSlide(0);
    feature.appendChild(pager);
    items.appendChild(feature);
    startRotation();
  }

  function appendHomeEmpty(target, text) {
    var empty = document.createElement('p');
    empty.className = 'home-empty';
    empty.textContent = text;
    target.appendChild(empty);
  }

  function homeRequest(promise) {
    return promise.then(function (value) {
      return { value: value, error: null };
    }).catch(function () {
      return { value: null, error: true };
    });
  }

  // El destacado propone algo distinto de lo que ya está en «Escuchado recientemente».
  function pickFeaturedAlbums(recentAlbums, lists) {
    var used = {};
    var picked = [];
    function take(list) {
      list.forEach(function (album) {
        var id = album && album.id !== undefined ? String(album.id) : '';
        if (!id || used[id] || picked.length === 10) return;
        used[id] = true;
        picked.push(album);
      });
    }
    recentAlbums.slice(0, 8).forEach(function (album) { used[String(album.id)] = true; });
    lists.forEach(take);
    // Biblioteca tan pequeña que todo es reciente.
    if (!picked.length) {
      used = {};
      take(recentAlbums);
    }
    return picked;
  }

  // Navidrome solo cuenta reproducciones por álbum: se suman por artista.
  function mostPlayedArtists(frequentAlbums, artistGroups, limit) {
    var plays = {};
    frequentAlbums.forEach(function (album) {
      var id = album && album.artistId;
      if (id) plays[id] = (plays[id] || 0) + (Number(album.playCount) || 0);
    });
    var found = [];
    artistGroups.forEach(function (group) {
      (group.artist || []).forEach(function (artist) {
        if (plays[artist.id] > 0 && !/^(various artists|varios artistas)$/i.test(artist.name || '')) {
          found.push(artist);
        }
      });
    });
    return found.sort(function (left, right) { return plays[right.id] - plays[left.id]; }).slice(0, limit);
  }

  function loadHome(generation) {
    stopHomeFeatureRotation();
    title.textContent = '';
    loaderMessage('Cargando tu biblioteca…');
    return Promise.all([
      homeRequest(api.getAlbumList('recent')),
      homeRequest(getOwnedPlaylists()),
      homeRequest(api.getAlbumList('newest')),
      homeRequest(api.getArtists()),
      homeRequest(api.getStarred()),
      homeRequest(api.getAlbumList('frequent', 500)),
      homeRequest(api.getAlbumList('random'))
    ]).then(function (results) {
      if (generation !== navigationGeneration) return;
      clearItems();
      var recentAlbums = results[0].value || [];
      var playlists = results[1].value || [];
      var albums = results[2].value || [];
      var artistGroups = results[3].value || [];
      var favorites = results[4].value || { song: [], album: [] };
      var frequentAlbums = results[5].value || [];
      var randomAlbums = results[6].value || [];
      var favoriteSongs = favorites.song || [];
      var favoriteAlbums = favorites.album || [];

      var featuredAlbums = pickFeaturedAlbums(recentAlbums, [randomAlbums, albums, frequentAlbums]);
      renderHomeFeature(featuredAlbums);

      var recent = homeSection('Escuchado recientemente', null, 'recent');
      recent.classList.add('home-recent-section');
      if (recentAlbums.length) {
        var recentHeading = document.createElement('div');
        recentHeading.className = 'home-subheading-row';
        var recentLabel = document.createElement('h3');
        recentLabel.className = 'home-subheading';
        recentLabel.textContent = 'Álbumes';
        recentHeading.appendChild(recentLabel);
        var recentAlbumRow = document.createElement('div');
        recentAlbumRow.className = 'home-row home-recent-albums';
        addCarouselControls(recentAlbumRow, recentHeading, 'Álbumes escuchados recientemente');
        recent.appendChild(recentHeading);
        recent.appendChild(recentAlbumRow);
        recentAlbums.slice(0, 8).forEach(function (item) { albumCard(item, recentAlbumRow); });
      }
      if (results[0].error) {
        appendHomeEmpty(recent, 'No se pudo cargar este apartado.');
      } else if (!recentAlbums.length) {
        appendHomeEmpty(recent, 'Aún no hay álbumes escuchados recientemente.');
      }

      var playlistRow = homeSection('Tus playlists', 'playlists');
      playlists.slice(0, 8).forEach(function (playlist) {
        playlistCard(playlist, playlistRow, true);
      });
      if (results[1].error) appendHomeEmpty(playlistRow, 'No se pudo cargar este apartado.');
      else if (!playlists.length) appendHomeEmpty(playlistRow, 'No hay playlists en tu biblioteca.');

      var newestAlbums = homeSection('Últimos álbumes', 'albums');
      albums.slice(0, 8).forEach(function (item) { albumCard(item, newestAlbums); });
      if (results[2].error) appendHomeEmpty(newestAlbums, 'No se pudo cargar este apartado.');
      else if (!albums.length) appendHomeEmpty(newestAlbums, 'No hay álbumes disponibles.');

      var artists = homeSection('Artistas más escuchados', 'artists', 'artistas');
      var topArtists = mostPlayedArtists(frequentAlbums, artistGroups, 8);
      topArtists.forEach(function (item) { artistCard(item, artists); });
      if (results[3].error || results[5].error) {
        appendHomeEmpty(artists, 'No se pudo cargar este apartado.');
      } else if (!topArtists.length) {
        appendHomeEmpty(artists, 'Aún no hay artistas escuchados.');
      }

      var favoriteSongRow = homeSection('Canciones favoritas', 'playlists', 'favorite-songs');
      favoriteSongRow.classList.add('home-favorite-song-row');
      favoriteSongs.slice(0, 6).forEach(function (track, index) {
        favoriteSongCard(track, favoriteSongs, index, favoriteSongRow);
      });
      if (results[4].error) appendHomeEmpty(favoriteSongRow, 'No se pudo cargar este apartado.');
      else if (!favoriteSongs.length) {
        appendHomeEmpty(favoriteSongRow, 'Aún no tienes canciones favoritas.');
      }

      var favoriteAlbumRow = homeSection('Álbumes favoritos', 'playlists', 'favorite-albums');
      favoriteAlbumRow.classList.add('home-favorite-album-row');
      favoriteAlbums.slice(0, 6).forEach(function (item) { favoriteAlbumCard(item, favoriteAlbumRow); });
      if (results[4].error) appendHomeEmpty(favoriteAlbumRow, 'No se pudo cargar este apartado.');
      else if (!favoriteAlbums.length) {
        appendHomeEmpty(favoriteAlbumRow, 'Aún no tienes álbumes favoritos.');
      }

      var topRow = homeSection('Más escuchados', null);
      frequentAlbums.slice(0, 6).forEach(function (item) { albumCard(item, topRow); });
      if (results[5].error) {
        appendHomeEmpty(topRow, 'No se pudo cargar este apartado.');
      } else if (!frequentAlbums.length) {
        appendHomeEmpty(topRow, 'Navidrome aún no ofrece datos de reproducciones populares.');
      }

      var hasUnavailableSections = results.slice(0, 6).some(function (result) { return result.error; });
      setMessage(hasUnavailableSections ? 'Algunos apartados no están disponibles en este momento.' :
        '');
    });
  }

  function loaderMessage(text) { setMessage(text); }

  function discoverySection(label, rowClass) {
    var section = document.createElement('section');
    section.className = 'discovery-section';
    var heading = document.createElement('div');
    heading.className = 'discovery-section-heading';
    var title = document.createElement('h2');
    title.textContent = label;
    heading.appendChild(title);
    var row = document.createElement('div');
    row.className = rowClass || 'home-row discovery-row';
    if (row.classList.contains('home-row')) addCarouselControls(row, heading, label);
    section.appendChild(heading);
    section.appendChild(row);
    items.appendChild(section);
    return row;
  }

  function sampleItems(values, count) {
    var sample = values.slice(0, count);
    for (var index = count; index < values.length; index++) {
      var swapIndex = Math.floor(Math.random() * (index + 1));
      if (swapIndex < count) sample[swapIndex] = values[index];
    }
    return sample;
  }

  function loadDiscovery(generation) {
    loaderMessage('Buscando algo distinto en tu biblioteca…');
    return Promise.all([
      homeRequest(api.getAlbumList('random')),
      homeRequest(api.getRandomSongs()),
      homeRequest(api.getArtists()),
      homeRequest(api.getGenres())
    ]).then(function (results) {
      if (generation !== navigationGeneration) return;
      clearItems();
      var albums = results[0].value || [];
      var songs = results[1].value || [];
      var artistGroups = results[2].value || [];
      var genres = (results[3].value || []).filter(function (genre) {
        return genre && genre.value;
      }).sort(function (left, right) {
        return String(left.value).localeCompare(String(right.value), 'es', {
          sensitivity: 'accent'
        });
      });
      var artists = [];
      artistGroups.forEach(function (group) {
        (group.artist || []).forEach(function (artist) { artists.push(artist); });
      });

      if (albums.length) {
        var featuredAlbum = albums[0];
        var openFeatured = document.createElement('button');
        openFeatured.type = 'button';
        openFeatured.className = 'primary-button detail-action';
        openFeatured.textContent = 'Explorar álbum';
        openFeatured.addEventListener('click', function () { openAlbum(featuredAlbum); });
        renderDetail('ÁLBUM DESTACADO',
          featuredAlbum.coverArt || featuredAlbum.id, '',
          [openFeatured]);
        detailHeader.classList.add('discovery-hero');
        var featureCopy = detailHeader.querySelector('.detail-copy');
        var featureDescription = featureCopy.querySelector('.detail-description');
        var featureTitle = document.createElement('h2');
        featureTitle.className = 'discovery-feature-title';
        featureTitle.textContent = featuredAlbum.name || 'Álbum destacado';
        var featureArtist = document.createElement('p');
        featureArtist.className = 'discovery-feature-artist';
        featureArtist.textContent = featuredAlbum.artist || 'Artista no disponible';
        featureCopy.insertBefore(featureTitle, featureDescription);
        featureCopy.insertBefore(featureArtist, featureDescription);
        featureDescription.remove();
        var albumRow = discoverySection('Más álbumes al azar');
        albums.slice(1, 9).forEach(function (album) { albumCard(album, albumRow); });
      } else {
        var emptyAlbums = discoverySection('Álbumes para explorar');
        appendHomeEmpty(emptyAlbums, results[0].error ?
          'No se pudo cargar esta selección.' : 'Navidrome no encontró álbumes para esta selección.');
      }

      var songList = discoverySection('Canciones aleatorias de tu biblioteca', 'discovery-track-list');
      songs.forEach(function (song, index) {
        trackRow(song, '', songs, index, null, songList);
      });
      if (results[1].error) appendHomeEmpty(songList, 'No se pudieron cargar las canciones.');
      else if (!songs.length) appendHomeEmpty(songList, 'No hay canciones disponibles para descubrir.');

      var artistRow = discoverySection('Artistas para explorar');
      sampleItems(artists, 8).forEach(function (artist) {
        artistCard(artist, artistRow);
      });
      if (results[2].error) appendHomeEmpty(artistRow, 'No se pudieron cargar los artistas.');
      else if (!artists.length) appendHomeEmpty(artistRow, 'No hay artistas disponibles.');

      var genreGrid = discoverySection('Géneros', 'discovery-genre-grid');
      genres.forEach(function (genre) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'discovery-genre';
        var name = document.createElement('span');
        name.className = 'discovery-genre-name';
        name.textContent = genre.value;
        var count = document.createElement('span');
        count.className = 'discovery-genre-count';
        count.textContent = plural(Number(genre.songCount) || 0, 'canción', 'canciones');
        button.appendChild(name);
        button.appendChild(count);
        button.addEventListener('click', function () {
          openGenre(genre.value);
        });
        genreGrid.appendChild(button);
      });
      if (results[3].error) appendHomeEmpty(genreGrid, 'No se pudieron cargar los géneros.');
      else if (!genres.length) appendHomeEmpty(genreGrid, 'Tu biblioteca no incluye géneros para explorar.');

      var anyError = results.some(function (result) { return result.error; });
      var contentCount = albums.length + songs.length + artists.length + genres.length;
      setMessage(anyError ? 'Algunos apartados de Descubrir no están disponibles.' :
        contentCount ? '' : 'No hay contenido disponible para descubrir todavía.');
    });
  }

  var coverPassword = document.getElementById('playlist-cover-password');
  var coverAuth = document.getElementById('playlist-cover-auth');
  document.getElementById('playlist-cover-file').addEventListener('change', function () {
    coverPassword.value = '';
    coverAuth.hidden = !this.files.length || !api || Boolean(api.password);
  });

  function openPlaylistEditor(playlist) {
    coverPassword.value = '';
    coverAuth.hidden = true;
    editingPlaylist = playlist || null;
    document.getElementById('playlist-cover-row').hidden = !isOwnedPlaylist(playlist);
    document.getElementById('playlist-cover-file').value = '';
    document.getElementById('playlist-editor-title').textContent =
      editingPlaylist ? 'Editar playlist' : 'Crear playlist';
    document.getElementById('playlist-name').value = editingPlaylist ? editingPlaylist.name || '' : '';
    document.getElementById('playlist-description').value =
      editingPlaylist ? editingPlaylist.comment || editingPlaylist.description || '' : '';
    document.getElementById('playlist-editor-message').textContent = '';
    var editor = document.getElementById('playlist-editor');
    editor.hidden = false;
    // Sin foco automático: el teclado sale al tocar un campo.
    if (!releaseEditor) releaseEditor = SonarisPlaylistTools.hold(editor);
  }

  function closePlaylistEditor() {
    coverPassword.value = '';
    document.getElementById('playlist-cover-file').value = '';
    document.getElementById('playlist-editor').hidden = true;
    editingPlaylist = null;
    if (releaseEditor) releaseEditor();
    releaseEditor = null;
  }

  function renamePlaylist(playlist) {
    openPlaylistEditor(playlist);
  }

  function deletePlaylist(playlist) {
    pendingDeletePlaylist = playlist;
    document.getElementById('playlist-delete-message').textContent =
      '¿Eliminar "' + (playlist.name || '') + '"? Esta acción se sincronizará con Navidrome.';
    document.getElementById('playlist-delete-error').textContent = '';
    document.getElementById('playlist-delete-confirm').hidden = false;
    document.getElementById('playlist-delete-cancel').focus();
  }

  function savePlaylist() {
    var name = document.getElementById('playlist-name').value.trim();
    var description = document.getElementById('playlist-description').value.trim();
    var message = document.getElementById('playlist-editor-message');
    var saveButton = document.getElementById('playlist-editor-save');
    if (!name) {
      message.textContent = 'Escribe un nombre para la playlist.';
      document.getElementById('playlist-name').focus();
      return;
    }
    var selection = editingPlaylist;
    var client = api;
    var file = selection && document.getElementById('playlist-cover-file').files[0];
    var unchanged = selection && name === selection.name &&
      description === (selection.comment || selection.description || '');
    if (unchanged && !file) {
      closePlaylistEditor();
      return;
    }
    saveButton.disabled = true;
    function updateDetails() {
      if (!selection) return client.createPlaylist(name, [], description);
      if (!unchanged) return client.updatePlaylist(selection.id, { name: name, comment: description });
    }
    var request = Promise.resolve();
    if (file) {
      if (!client.password && !coverPassword.value) {
        coverAuth.hidden = false;
        message.textContent = 'Introduce tu contraseña para autorizar la subida.';
        saveButton.disabled = false;
        coverPassword.focus();
        return;
      }
      message.textContent = 'Subiendo portada…';
      request = SonarisPlaylistsView.prepareCover(file).then(function (image) {
        if (client !== api || selection !== editingPlaylist) return;
        var upload = SonarisPlaylistsView.uploadCover(client, selection, image, coverPassword.value);
        coverPassword.value = '';
        return upload;
      });
    }
    request.then(function () {
      if (client === api && selection === editingPlaylist) return updateDetails();
    }).then(function () {
      if (client !== api || selection !== editingPlaylist) return;
      var editedId = editingPlaylist && editingPlaylist.id;
      closePlaylistEditor();
      setMessage('Playlist guardada en Navidrome');
      if (editedId && activePlaylist && activePlaylist.id === editedId) openPlaylist(editedId);
      else loadSection('playlists');
    }).catch(function (error) {
      if (client !== api || selection !== editingPlaylist) return;
      message.textContent = error.message;
    }).then(function () {
      saveButton.disabled = false;
    });
  }

  function confirmDeletePlaylist() {
    if (!pendingDeletePlaylist) return;
    var playlist = pendingDeletePlaylist;
    var button = document.getElementById('playlist-delete-submit');
    button.disabled = true;
    api.deletePlaylist(playlist.id).then(function () {
      document.getElementById('playlist-delete-confirm').hidden = true;
      pendingDeletePlaylist = null;
      activePlaylist = null;
      setMessage('Playlist eliminada de Navidrome');
      loadSection('playlists');
    }).catch(function (error) {
      document.getElementById('playlist-delete-error').textContent = error.message;
    }).then(function () {
      button.disabled = false;
    });
  }

  var pickerSession = null;
  var lastPlaylist = Object.create(null);

  function openPlaylistPicker(track) {
    var key = 'sonaris.playlist.last.' + JSON.stringify([api.serverUrl, api.username]);
    var session = { api: api, key: key, track: track, choices: [] };
    pickerSession = session;
    var select = document.getElementById('playlist-picker-select');
    var confirm = document.getElementById('playlist-picker-confirm');
    var message = document.getElementById('playlist-picker-message');
    select.textContent = '';
    select.disabled = confirm.disabled = true;
    message.textContent = 'Cargando playlists…';
    document.getElementById('playlist-picker').hidden = false;
    document.getElementById('playlist-picker-close').focus();
    return getOwnedPlaylists().then(function (playlists) {
      if (!pickerCurrent(session)) return;
      var preferred = lastPlaylist[key];
      try { preferred = preferred || window.localStorage.getItem(key); } catch (ignore) {}
      session.choices = playlists.filter(function (list) { return list.owner && isOwnedPlaylist(list); });
      session.choices.forEach(function (playlist) {
        var option = document.createElement('option');
        option.value = playlist.id;
        option.textContent = playlist.name;
        option.selected = String(playlist.id) === preferred;
        select.appendChild(option);
      });
      var empty = !session.choices.length;
      message.textContent = empty ? 'No tienes playlists propias. Crea una desde Listas.' : '';
      select.disabled = confirm.disabled = empty;
      if (!empty) select.focus();
    }).catch(function (error) {
      if (pickerCurrent(session)) message.textContent = error.message;
    });
  }

  function pickerCurrent(session) {
    return session === pickerSession && api === session.api &&
      !document.getElementById('playlist-picker').hidden;
  }

  function closePlaylistPicker() {
    document.getElementById('playlist-picker').hidden = true;
    pickerSession = null;
  }

  function addPickedSong() {
    var session = pickerSession;
    var select = document.getElementById('playlist-picker-select');
    var confirm = document.getElementById('playlist-picker-confirm');
    var message = document.getElementById('playlist-picker-message');
    var playlistId = select.value;
    if (!session || !pickerCurrent(session) || confirm.disabled || !playlistId) return;
    var playlist = session.choices.find(function (item) { return String(item.id) === playlistId; });
    if (!isOwnedPlaylist(playlist)) return;
    var songId = session.track.id;
    select.disabled = confirm.disabled = true;
    message.textContent = 'Añadiendo canción…';
    return api.updatePlaylist(playlistId, { songIdsToAdd: [songId] }).then(function () {
      if (api !== session.api) return;
      lastPlaylist[session.key] = playlistId;
      try { window.localStorage.setItem(session.key, playlistId); } catch (ignore) {}
      if (pickerCurrent(session)) closePlaylistPicker();
      showToast('✓ Canción añadida a «' + playlist.name + '»', true);
    }).catch(function (error) {
      if (!pickerCurrent(session)) return;
      message.textContent = error.message || 'No se pudo añadir la canción.';
      select.disabled = confirm.disabled = false;
    });
  }

  function renderSocial(snapshot) {
    snapshot = snapshot || { ready: false, users: [], error: '' };
    var previousFocus = document.activeElement && items.contains(document.activeElement) ?
      document.activeElement.getAttribute('data-social-focus') : '';
    var previousValue = document.activeElement && typeof document.activeElement.value === 'string' ?
      document.activeElement.value : '';
    var previousCaret = previousFocus ? document.activeElement.selectionStart : null;
    var musicWasOpen = musicPanel && items.contains(musicPanel.box);
    var musicFocus = musicWasOpen && musicPanel.box.contains(document.activeElement) ? document.activeElement : null;
    socialRendered = socialSignature(snapshot);
    clearItems();
    items.classList.add('is-social');

    var panel = document.createElement('section');
    panel.className = 'social-dashboard social-dashboard--desktop';

    function text(tag, className, value) {
      var element = document.createElement(tag);
      element.className = className || '';
      element.textContent = value || '';
      return element;
    }

    function avatar(username, nickname, showCurrentAvatar) {
      var container = text('span', 'social-avatar', '');
      var initials = text('span', 'social-avatar-initials',
        (nickname || username || '?').trim().slice(0, 1).toUpperCase());
      container.appendChild(initials);
      if (showCurrentAvatar && api && typeof api.avatarUrl === 'function') {
        var image = document.createElement('img');
        image.className = 'social-avatar-image';
        image.alt = '';
        image.setAttribute('aria-hidden', 'true');
        image.src = api.avatarUrl(api.username);
        image.addEventListener('load', function () { container.classList.add('has-image'); });
        image.addEventListener('error', function () {
          if (image.parentNode) image.parentNode.removeChild(image);
        });
        container.appendChild(image);
      }
      return container;
    }

    function action(label, callback, focusKey, primary) {
      var control = document.createElement('button');
      control.type = 'button';
      control.className = primary ? 'primary-button social-action' : 'social-action';
      control.textContent = label;
      if (focusKey) control.setAttribute('data-social-focus', focusKey);
      control.addEventListener('click', callback);
      return control;
    }

    function appendListeningStatus(target, listening) {
      if (!listening) return;
      var status = document.createElement('div');
      status.className = 'social-listening';
      if (listening.coverArt) {
        var cover = document.createElement('img');
        cover.className = 'social-listening-cover';
        setCover(cover, listening.coverArt, 96);
        status.appendChild(cover);
      }
      var copy = document.createElement('div');
      copy.className = 'social-listening-copy';
      var listeningTrack = text('span', 'social-user-track', '');
      setIconText(listeningTrack, listening.playing ? 'playing' : 'pause',
        listening.title + (listening.artist ? ' · ' + listening.artist : ''));
      copy.appendChild(listeningTrack);
      var duration = Math.max(0, Number(listening.durationSeconds) || 0);
      var position = Math.max(0, Number(listening.positionSeconds) || 0);
      if (duration > 0) {
        var progress = document.createElement('div');
        progress.className = 'social-listening-progress';
        progress.setAttribute('role', 'progressbar');
        progress.setAttribute('aria-valuemin', '0');
        progress.setAttribute('aria-valuemax', String(Math.round(duration)));
        progress.setAttribute('aria-valuenow', String(Math.round(position)));
        var fill = document.createElement('span');
        fill.style.width = Math.min(100, duration ? position / duration * 100 : 0) + '%';
        progress.appendChild(fill);
        copy.appendChild(progress);
        var clock = function (value) {
          var seconds = Math.floor(value);
          return Math.floor(seconds / 60) + ':' + ('0' + (seconds % 60)).slice(-2);
        };
        copy.appendChild(text('span', 'social-listening-time', clock(position) + ' / ' + clock(duration)));
      }
      status.appendChild(copy);
      if (listening.id) {
        status.appendChild(action('Escuchar', function () {
          api.getSong(listening.id).then(function (song) {
            if (!song) throw new Error('Esa canción ya no está disponible.');
            queueTracksOrSuggest([song], 0, false);
          }).catch(function (error) {
            setMessage('No se pudo reproducir: ' + error.message);
          });
        }, 'play-' + listening.id));
      }
      target.appendChild(status);
    }

    function runAction(control, operation, successMessage) {
      control.disabled = true;
      operation().then(function () {
        setMessage(successMessage || '');
      }).catch(function (error) {
        setMessage('No se pudo completar la acción: ' + error.message);
      }).then(function () {
        control.disabled = false;
      });
    }

    if (!snapshot.hasProfile) {
      var setup = text('section', 'social-section social-discovery-section', '');
      if (!snapshot.ready) {
        setup.appendChild(text('h3', 'social-subheading', 'Social necesita Sonaris Listen'));
        setup.appendChild(text('p', 'social-copy', snapshot.error ||
          'Conéctalo en la pestaña Listen y vuelve aquí. Tu música sigue funcionando igual.'));
      } else {
        setup.appendChild(text('h3', 'social-subheading', 'Elige tu nick'));
        setup.appendChild(text('p', 'social-copy', 'Es único: nadie más puede tener el mismo.'));
        var setupForm = text('form', 'social-search', '');
        var setupInput = document.createElement('input');
        setupInput.type = 'text';
        setupInput.minLength = 2;
        setupInput.maxLength = 24;
        setupInput.value = snapshot.suggestedNickname || '';
        setupInput.setAttribute('aria-label', 'Nick');
        setupInput.setAttribute('data-social-focus', 'nickname-new');
        var setupButton = text('button', 'primary-button social-action', 'Crear mi perfil');
        setupButton.type = 'submit';
        setupForm.appendChild(setupInput);
        setupForm.appendChild(setupButton);
        setupForm.addEventListener('submit', function (event) {
          event.preventDefault();
          setupButton.disabled = true;
          social.createProfile(setupInput.value).then(function () {
            setMessage('');
          }).catch(function (error) {
            setMessage(error.message);
            setupButton.disabled = false;
          });
        });
        setup.appendChild(setupForm);
      }
      panel.appendChild(setup);
      items.appendChild(panel);
      return;
    }

    var profileHero = document.createElement('header');
    profileHero.className = 'social-profile-hero';
    var profileIdentity = document.createElement('div');
    profileIdentity.className = 'social-profile-identity';
    profileIdentity.appendChild(avatar(api && api.username, snapshot.profile && snapshot.profile.nickname, true));
    var friends = snapshot.users.filter(function (user) { return user.isFriend; });
    var incomingCount = snapshot.users.filter(function (user) { return user.incomingRequest; }).length;
    var outgoingCount = snapshot.users.filter(function (user) { return user.requested; }).length;
    var metrics = document.createElement('div');
    metrics.className = 'social-profile-metrics';
    [
      { value: friends.length, label: 'Amigos' },
      { value: incomingCount, label: 'Recibidas' },
      { value: outgoingCount, label: 'Enviadas' }
    ].forEach(function (metric) {
      var item = document.createElement('div');
      item.className = 'social-profile-metric';
      item.appendChild(text('strong', '', String(metric.value)));
      item.appendChild(text('span', '', metric.label));
      metrics.appendChild(item);
    });
    var profileCopy = document.createElement('div');
    profileCopy.className = 'social-profile-copy';
    profileCopy.appendChild(text('p', 'ritmo-eyebrow', 'PERFIL SONARIS-KV'));
    profileCopy.appendChild(text('h2', '', snapshot.profile ? snapshot.profile.nickname : 'Perfil social'));
    profileCopy.appendChild(text('p', 'social-copy',
      'Tu nick es único: nadie más puede usarlo.'));
    profileIdentity.appendChild(profileCopy);
    profileHero.appendChild(profileIdentity);
    profileHero.appendChild(metrics);
    if (snapshot.profile) {
      var nicknameForm = document.createElement('form');
      nicknameForm.className = 'social-search social-nickname-form';
      var nicknameInput = document.createElement('input');
      nicknameInput.type = 'text';
      nicknameInput.maxLength = 24;
      nicknameInput.minLength = 2;
      nicknameInput.value = snapshot.profile.nickname;
      nicknameInput.setAttribute('aria-label', 'Cambiar nick');
      nicknameInput.setAttribute('data-social-focus', 'nickname-edit');
      var nicknameButton = document.createElement('button');
      nicknameButton.type = 'submit';
      nicknameButton.className = 'social-action';
      nicknameButton.textContent = 'Cambiar nick';
      nicknameForm.appendChild(nicknameInput);
      nicknameForm.appendChild(nicknameButton);
      nicknameForm.addEventListener('submit', function (event) {
        event.preventDefault();
        runAction(nicknameButton, function () {
          return social.updateNickname(nicknameInput.value);
        }, 'Nick actualizado');
      });
      profileHero.appendChild(nicknameForm);
    }
    profileHero.appendChild(text('p', 'social-warning',
      'Tu nick lo ven los usuarios de este servidor; la canción que escuchas, solo tus amigos.'));
    panel.appendChild(profileHero);

    var friendsSection = document.createElement('section');
    friendsSection.className = 'social-section social-friends-section';
    friendsSection.appendChild(text('h3', 'social-subheading', 'Amigos (' + friends.length + ')'));
    if (!friends.length) {
      friendsSection.appendChild(text('p', 'social-copy', 'Aún no tienes amigos. Busca su nick para enviar una solicitud.'));
    }
    // Primero quien está escuchando, luego quien está en línea.
    function rank(user) { return user.listening && user.listening.playing ? 0 : user.online ? 1 : 2; }
    friends.slice().sort(function (left, right) {
      return rank(left) - rank(right) || left.nickname.localeCompare(right.nickname);
    }).forEach(function (user) {
      var row = document.createElement('div');
      row.className = 'social-user social-user-card';
      row.appendChild(avatar(user.username, user.nickname, false));
      var details = document.createElement('div');
      details.className = 'social-user-details social-friend-details';
      var identity = text('div', 'social-user-identity', '');
      identity.appendChild(text('strong', 'social-user-name', user.nickname));
      var state = text('span', 'social-user-state ' + (user.online ? 'is-online' : 'is-offline'),
        user.online ? 'En línea' : 'Desconectado');
      identity.appendChild(state);
      details.appendChild(identity);
      if (user.listening) {
        appendListeningStatus(details, user.listening);
      } else if (user.online) {
        details.appendChild(text('span', 'social-user-track', 'No comparte una canción ahora'));
      }
      row.appendChild(details);
      var removeKey = 'remove-' + user.username;
      row.appendChild(action(armedConfirm === removeKey ? '¿Seguro? Pulsa otra vez' : 'Eliminar amigo', function () {
        // Pide una segunda pulsación para no perder una amistad sin querer.
        if (armedConfirm !== removeKey) {
          armedConfirm = removeKey;
          this.textContent = '¿Seguro? Pulsa otra vez';
          return;
        }
        armedConfirm = '';
        runAction(this, function () { return social.removeFriend(user.username); }, 'Amigo eliminado');
      }, 'remove-' + user.username));
      friendsSection.appendChild(row);
    });
    panel.appendChild(friendsSection);

    var incomingRequests = snapshot.users.filter(function (user) { return user.incomingRequest; });
    var outgoingRequests = snapshot.users.filter(function (user) { return user.requested; });
    function renderRequestSection(sectionClass, heading, users, incoming) {
      if (!users.length) return;
      var section = document.createElement('section');
      section.className = 'social-section ' + sectionClass;
      section.appendChild(text('h3', 'social-subheading', heading + ' (' + users.length + ')'));
      users.forEach(function (user) {
        var row = document.createElement('div');
        row.className = 'social-user social-user-card social-request-card';
        row.appendChild(avatar(user.username, user.nickname, false));
        var details = document.createElement('div');
        details.className = 'social-user-details';
        details.appendChild(text('strong', 'social-user-name', user.nickname));
        details.appendChild(text('span', 'social-request-state',
          incoming ? 'Quiere conectar contigo' : user.declined ? 'No aceptada' : 'Esperando respuesta'));
        row.appendChild(details);
        if (incoming) {
          row.appendChild(action('Aceptar solicitud', function () {
            runAction(this, function () { return social.acceptRequest(user.username); }, 'Solicitud aceptada');
          }, 'accept-' + user.username, true));
          row.appendChild(action('Rechazar', function () {
            runAction(this, function () { return social.rejectRequest(user.username); }, 'Solicitud rechazada');
          }, 'reject-' + user.username));
        } else {
          row.appendChild(action('Cancelar solicitud', function () {
            runAction(this, function () { return social.cancelRequest(user.username); }, 'Solicitud cancelada');
          }, 'cancel-' + user.username));
        }
        section.appendChild(row);
      });
      panel.appendChild(section);
    }
    renderRequestSection('social-incoming-section', 'Solicitudes recibidas', incomingRequests, true);
    renderRequestSection('social-outgoing-section', 'Solicitudes enviadas', outgoingRequests, false);

    var searchSection = document.createElement('section');
    searchSection.className = 'social-section social-discovery-section';
    searchSection.appendChild(text('h3', 'social-subheading', 'Descubrir personas'));
    var searchForm = document.createElement('form');
    searchForm.className = 'social-search';
    var searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.maxLength = 24;
    searchInput.value = socialSearchQuery;
    searchInput.placeholder = 'Escribe un nick';
    searchInput.setAttribute('aria-label', 'Buscar perfiles por nick');
    searchInput.setAttribute('data-social-focus', 'search');
    searchForm.appendChild(searchInput);
    searchForm.addEventListener('submit', function (event) { event.preventDefault(); });
    // Se filtra mientras se escribe.
    function filterPeople(event) {
      // A medias de escribir una tilde no se puede sustituir el campo.
      if (event.isComposing || socialSearchQuery === searchInput.value) return;
      socialSearchQuery = searchInput.value;
      renderSocial(socialSnapshot);
    }
    searchInput.addEventListener('input', filterPeople);
    searchInput.addEventListener('compositionend', filterPeople);
    searchSection.appendChild(searchForm);

    var query = socialSearchQuery.trim().toLowerCase();
    var results = snapshot.users.filter(function (user) {
      return (!query || user.nickname.toLowerCase().indexOf(query) !== -1) &&
        !user.isFriend && !user.incomingRequest && !user.requested;
    });
    results.sort(function (left, right) {
      return left.nickname.toLowerCase().localeCompare(right.nickname.toLowerCase());
    });
    if (!results.length) {
      searchSection.appendChild(text('p', 'social-copy', query ?
        'No se encontraron perfiles con ese nick.' : 'No hay más perfiles disponibles en este servidor.'));
    }
    results.forEach(function (user) {
      var row = document.createElement('div');
      row.className = 'social-user social-user-card';
      row.appendChild(avatar(user.username, user.nickname, false));
      var details = document.createElement('div');
      details.className = 'social-user-details';
      details.appendChild(text('strong', 'social-user-name', user.nickname));
      details.appendChild(text('span', 'social-user-state ' + (user.online ? 'is-online' : 'is-offline'),
        user.online ? 'En línea' : 'Desconectado'));
      var control;
      control = action(user.restoreFriend ? 'Volver a añadir' : 'Añadir amigo', function () {
        runAction(this, function () { return social.requestFriend(user.username); },
          user.restoreFriend ? 'Amigo añadido' : 'Solicitud enviada');
      }, 'add-' + user.username, true);
      row.appendChild(details);
      row.appendChild(control);
      searchSection.appendChild(row);
    });
    panel.appendChild(searchSection);

    if (snapshot.error) panel.appendChild(text('p', 'ritmo-error', snapshot.error));
    items.appendChild(panel);
    if (window.SonarisMusicSocial && snapshot.hasProfile) {
      if (musicPanel && musicPanel.api === api && musicWasOpen) {
        musicPanel.update(snapshot, panel);
        if (musicFocus && panel.contains(musicFocus)) musicFocus.focus({ preventScroll: true });
      } else {
        var client = api;
        var session = social;
        function currentMusicSession() { return client === api && session === social; }
        musicPanel = window.SonarisMusicSocial.mount(panel, {
          api: client, snapshot: snapshot, device: 'ipad', valid: currentMusicSession,
          refresh: function () { return session.refresh(); },
          friendship: session,
          album: function (item) { openAlbum({ id: item.id, name: item.title }); },
          artist: function (item) { openArtist({ id: item.id, name: item.title }); },
          playlist: function (id) { openPlaylist(id); },
          cover: setCover,
          play: function (songs) { queueTracksOrSuggest(songs, 0, false); },
          queue: function (song) {
            if (isRitmoGuest()) return queueTracksOrSuggest([song], 0, true);
            if (window.SonarisConnect && window.SonarisConnect.enqueue &&
                window.SonarisConnect.enqueue(song, 'append')) return;
            if (SonarisKVPlayer.getCurrentTrack()) SonarisKVPlayer.addToQueue(song);
            else queueTracksOrSuggest([song], 0, true);
            showToast('Canción añadida');
          },
          at: function (song, seconds) {
            if (isRitmoGuest()) return queueTracksOrSuggest([song], 0, true);
            queueTracksOrSuggest([song], 0, true);
            var attempts = 0;
            function whenPlaying() {
              var track = SonarisKVPlayer.getCurrentTrack();
              if (!currentMusicSession() || track !== song || isRitmoGuest()) return;
              if (SonarisKVPlayer.getPlaybackState().isPlaying) SonarisKVPlayer.seekToPosition(seconds);
              else if (++attempts < 80) window.setTimeout(whenPlaying, 150);
              else setMessage('No se pudo ajustar la posición.');
            }
            window.setTimeout(whenPlaying, 150);
          },
          invite: function (name) {
            if (!ritmo) throw new Error('Ritmo no está disponible.');
            var start = ritmo.getSnapshot().active ? Promise.resolve() : ritmo.createSession('Entre amigos');
            return start.then(function () {
              if (currentMusicSession()) return ritmo.inviteUser(name);
            }).then(function () { if (currentMusicSession()) loadSection('ritmo'); });
          }
        });
      }
    }

    if (previousFocus) {
      Array.prototype.some.call(items.querySelectorAll('[data-social-focus]'), function (element) {
        if (element.getAttribute('data-social-focus') !== previousFocus) return false;
        if (element.tagName === 'INPUT' && previousValue) element.value = previousValue;
        element.focus();
        // Los campos de búsqueda y texto conservan la posición del cursor.
        if (typeof previousCaret === 'number' && element.setSelectionRange) {
          element.setSelectionRange(previousCaret, previousCaret);
        }
        return true;
      });
    }
  }

  function renderRitmo(snapshot) {
    snapshot = snapshot || { active: false, role: 'none' };
    var previousFocus = document.activeElement && items.contains(document.activeElement) ?
      document.activeElement.getAttribute('data-ritmo-focus') : '';
    var previousValue = document.activeElement && typeof document.activeElement.value === 'string' ?
      document.activeElement.value : '';
    var previousSelection = document.activeElement && document.activeElement.selectionStart;
    clearItems();
    items.classList.add('is-ritmo');

    var panel = document.createElement('section');
    panel.className = 'ritmo-dashboard ritmo-dashboard--desktop';

    function text(tag, className, value) {
      var element = document.createElement(tag);
      element.className = className || '';
      element.textContent = value || '';
      return element;
    }

    function button(label, action, focusKey, primary) {
      var control = document.createElement('button');
      control.type = 'button';
      control.className = primary ? 'primary-button ritmo-action' : 'ritmo-action';
      control.textContent = label;
      if (focusKey) control.setAttribute('data-ritmo-focus', focusKey);
      control.addEventListener('click', action);
      return control;
    }

    if (!snapshot.active) {
      panel.classList.add('ritmo-dashboard--lobby');
      var lobbyHero = document.createElement('header');
      lobbyHero.className = 'ritmo-hero';
      lobbyHero.appendChild(text('p', 'ritmo-eyebrow', 'ESCUCHA COMPARTIDA'));
      lobbyHero.appendChild(text('h2', '', 'Escuchad la misma canción a la vez'));
      lobbyHero.appendChild(text('p', 'ritmo-copy',
        'El anfitrión controla la reproducción; los invitados escuchan sincronizados y pueden sugerir canciones.'));
      lobbyHero.appendChild(text('p', 'ritmo-warning',
        'Todos deben usar cuentas distintas en este mismo Navidrome y tener Sonaris Listen conectado.'));
      panel.appendChild(lobbyHero);

      var invitations = snapshot.invites || [];
      var invitationSection = document.createElement('section');
      invitationSection.className = 'ritmo-card ritmo-invitations-card';
      invitationSection.hidden = !invitations.length;
      invitationSection.appendChild(text('h3', 'ritmo-subheading', 'Invitaciones recibidas'));
      invitations.forEach(function (invitation, index) {
        var inviter = socialSnapshot.users.filter(function (user) {
          return user.username === invitation.host;
        })[0];
        var row = document.createElement('div');
        row.className = 'ritmo-suggestion ritmo-invitation-row';
        row.appendChild(text('span', '', (invitation.name || 'Sala Ritmo') +
          ' · te invita ' + (inviter ? inviter.nickname : invitation.host)));
        row.appendChild(button('Aceptar', function () {
          var control = this;
          control.disabled = true;
          ritmo.joinInvitedSession(invitation.sessionId).then(function () {
            setMessage('');
          }).catch(function (error) {
            setMessage('No se pudo aceptar la invitación: ' + error.message);
          }).then(function () { control.disabled = false; });
        }, 'direct-invite-' + index, true));
        row.appendChild(button('Rechazar', function () {
          var control = this;
          control.disabled = true;
          ritmo.rejectInvite(invitation.sessionId).then(function () {
            setMessage('');
          }).catch(function (error) {
            setMessage('No se pudo rechazar la invitación: ' + error.message);
            control.disabled = false;
          });
        }, 'reject-invite-' + index));
        invitationSection.appendChild(row);
      });
      panel.appendChild(invitationSection);

      var joinCards = document.createElement('div');
      joinCards.className = 'ritmo-lobby-grid';
      var createCard = document.createElement('section');
      createCard.className = 'ritmo-card ritmo-create-card';
      createCard.appendChild(text('h3', 'ritmo-subheading', 'Crear una sala'));
      var createLabel = text('label', 'ritmo-label', 'Nombre de la sala');
      var nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.maxLength = 80;
      nameInput.value = 'Sala de escucha';
      nameInput.className = 'ritmo-input';
      nameInput.setAttribute('data-ritmo-focus', 'create-name');
      createLabel.appendChild(nameInput);
      nameInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') createCard.querySelector('button').click();
      });
      createCard.appendChild(createLabel);
      createCard.appendChild(button('Crear sala', function () {
        var createButton = this;
        createButton.disabled = true;
        ritmo.createSession(nameInput.value).then(function () {
          setMessage('');
        }).catch(function (error) {
          setMessage('No se pudo crear Ritmo: ' + error.message);
        }).then(function () { createButton.disabled = false; });
      }, 'create'));

      var joinCard = document.createElement('section');
      joinCard.className = 'ritmo-card ritmo-join-card';
      joinCard.appendChild(text('h3', 'ritmo-subheading', 'Unirse a una sala'));
      var joinLabel = text('label', 'ritmo-label', 'Código o invitación de Ritmo');
      var joinInput = document.createElement('input');
      joinInput.type = 'text';
      joinInput.autocomplete = 'off';
      joinInput.placeholder = '8 caracteres o invitación sonaris-ritmo1-…';
      joinInput.className = 'ritmo-input';
      joinInput.setAttribute('data-ritmo-focus', 'join-code');
      joinLabel.appendChild(joinInput);
      joinInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') joinCard.querySelector('button').click();
      });
      joinCard.appendChild(joinLabel);
      joinCard.appendChild(button('Unirse a la sala', function () {
        var joinButton = this;
        joinButton.disabled = true;
        ritmo.joinSession(joinInput.value).then(function () {
          setMessage('');
        }).catch(function (error) {
          setMessage('No se pudo unir a Ritmo: ' + error.message);
        }).then(function () { joinButton.disabled = false; });
      }, 'join', true));
      createCard.querySelector('button').classList.add('primary-button');
      joinCards.appendChild(createCard);
      joinCards.appendChild(joinCard);
      panel.appendChild(joinCards);
    } else {
      panel.classList.add('ritmo-dashboard--active');
      var sessionHero = document.createElement('header');
      sessionHero.className = 'ritmo-hero ritmo-session-hero';
      sessionHero.appendChild(text('p', 'ritmo-eyebrow', snapshot.role === 'host' ? 'ANFITRIÓN' : 'INVITADO'));
      sessionHero.appendChild(text('h2', '', snapshot.name || 'Sala Ritmo'));
      sessionHero.appendChild(text('p', 'ritmo-copy',
        snapshot.role === 'host' ?
          'Tú controlas la música. La sala se cierra sola si todos los invitados se van.' :
          'Escuchas lo mismo que el anfitrión. Pide canciones desde el buscador.'));
      function displayName(user) {
        var found = socialSnapshot.users.filter(function (item) { return item.username === user; })[0];
        if (found) return found.nickname;
        var own = String(user).toLowerCase() === String(api.username).toLowerCase();
        return own && socialSnapshot.profile ? socialSnapshot.profile.nickname : user;
      }
      function copyButton(label, value, focusKey) {
        return button(label, function () {
          var copied = window.navigator && window.navigator.clipboard ?
            window.navigator.clipboard.writeText(value) : Promise.reject(new Error('sin portapapeles'));
          copied.then(function () { showToast('Copiado'); }).catch(function () {
            setMessage('No se pudo copiar. Selecciona el texto y cópialo a mano.');
          });
        }, focusKey);
      }
      panel.appendChild(sessionHero);
      var shareCard = document.createElement('section');
      shareCard.className = 'ritmo-card ritmo-share-card';
      shareCard.appendChild(text('p', 'ritmo-label', 'Código para unirse'));
      shareCard.appendChild(text('strong', 'ritmo-code', snapshot.sessionId));
      shareCard.appendChild(copyButton('Copiar código', snapshot.sessionId, 'copy-code'));
      shareCard.appendChild(copyButton('Copiar invitación', snapshot.invite || '', 'copy-invite'));
      var inviteInput = document.createElement('input');
      inviteInput.type = 'text';
      inviteInput.readOnly = true;
      inviteInput.value = snapshot.invite || '';
      inviteInput.className = 'ritmo-input ritmo-invite';
      inviteInput.setAttribute('aria-label', 'Invitación de Ritmo');
      inviteInput.setAttribute('data-ritmo-focus', 'invite');
      shareCard.appendChild(inviteInput);
      panel.appendChild(shareCard);

      var participantNames = [snapshot.host].concat(snapshot.participants.map(function (participant) {
        return participant.user;
      }));
      var participantSection = document.createElement('section');
      participantSection.className = 'ritmo-card ritmo-participants-card';
      participantSection.appendChild(text('h3', 'ritmo-subheading',
        'Participantes (' + participantNames.length + ')'));
      var participantList = document.createElement('div');
      participantList.className = 'ritmo-participant-list';
      participantNames.forEach(function (username) {
        var participant = document.createElement('div');
        participant.className = 'ritmo-participant-chip';
        participant.appendChild(text('span', 'ritmo-participant-avatar',
          displayName(username).slice(0, 1).toUpperCase()));
        var name = text('span', 'ritmo-participant-name', displayName(username));
        participant.appendChild(name);
        participant.appendChild(text('span', 'ritmo-participant-role',
          username === snapshot.host ? 'Anfitrión' : 'Escuchando'));
        if (snapshot.role === 'host' && username !== snapshot.host) {
          var kickKey = 'kick-' + username;
          var kick = button(armedConfirm === kickKey ? '¿Seguro?' : 'Expulsar', function () {
            if (armedConfirm !== kickKey) {
              armedConfirm = kickKey;
              kick.textContent = '¿Seguro?';
              return;
            }
            armedConfirm = '';
            kick.disabled = true;
            ritmo.kickUser(username).then(function () {
              setMessage(displayName(username) + ' ya no está en la sala');
            }).catch(function (error) {
              setMessage('No se pudo expulsar: ' + error.message);
              kick.disabled = false;
            });
          }, 'kick-' + username);
          participant.appendChild(kick);
        }
        participantList.appendChild(participant);
      });
      participantSection.appendChild(participantList);
      panel.appendChild(participantSection);

      var queueMode = snapshot.queueMode === 'open' ? 'open' : 'requests';
      var queueModeCard = document.createElement('section');
      queueModeCard.className = 'ritmo-card ritmo-queue-mode-card';
      queueModeCard.appendChild(text('h3', 'ritmo-subheading', 'Modo de cola compartida'));
      queueModeCard.appendChild(text('p', 'ritmo-copy', queueMode === 'open' ?
        'Cola abierta: los miembros añaden canciones directamente.' :
        'Cola cerrada: los miembros solicitan canciones y tú decides.'));
      if (snapshot.role === 'host') {
        var modeControls = document.createElement('div');
        modeControls.className = 'ritmo-queue-mode-controls';
        [
          { mode: 'requests', label: 'Solicitudes' },
          { mode: 'open', label: 'Cola abierta' }
        ].forEach(function (option) {
          var modeButton = button(option.label, function () {
            if (option.mode === queueMode) return;
            modeControls.querySelectorAll('button').forEach(function (control) {
              control.disabled = true;
            });
            ritmo.setQueueMode(option.mode).then(function () {
              setMessage(option.mode === 'open' ?
                'Cola abierta para todos los participantes' : 'Cola cerrada: solicitudes al líder');
            }).catch(function (error) {
              setMessage('No se pudo cambiar el modo de cola: ' + error.message);
            }).then(function () {
              modeControls.querySelectorAll('button').forEach(function (control) {
                control.disabled = false;
              });
            });
          }, 'queue-mode-' + option.mode, option.mode === queueMode);
          modeButton.classList.add('ritmo-queue-mode-button');
          modeButton.setAttribute('aria-pressed', String(option.mode === queueMode));
          modeControls.appendChild(modeButton);
        });
        queueModeCard.appendChild(modeControls);
      } else {
        var modeStatus = text('span', 'ritmo-queue-mode-status',
          queueMode === 'open' ? 'Abierta' : 'Solicitudes');
        modeStatus.setAttribute('aria-label', 'Modo actual: ' +
          (queueMode === 'open' ? 'cola abierta' : 'solicitudes al líder'));
        queueModeCard.appendChild(modeStatus);
      }
      panel.appendChild(queueModeCard);

      if (snapshot.role === 'host') {
        var sentInvitations = document.createElement('section');
        sentInvitations.className = 'ritmo-card ritmo-sent-invitations-card';
        sentInvitations.appendChild(text('h3', 'ritmo-subheading', 'Invitaciones enviadas'));
        var friends = socialSnapshot.users.filter(function (user) { return user.isFriend; });
        if (!friends.length) {
          sentInvitations.appendChild(text('p', 'ritmo-copy',
            'Añade amigos desde Social para poder invitarlos directamente a esta sala.'));
        }
        friends.slice().sort(function (left, right) {
          return Number(right.online) - Number(left.online) || left.nickname.localeCompare(right.nickname);
        }).forEach(function (friend, index) {
          var isInvited = (snapshot.invited || []).indexOf(friend.username) !== -1;
          var isRejected = (snapshot.rejected || []).indexOf(friend.username) !== -1;
          var participant = snapshot.participants.some(function (participant) {
            return participant.user === friend.username;
          });
          var invitationStatus = participant ? 'accepted' :
            (isRejected ? 'rejected' : (isInvited ? 'pending' : 'none'));
          var row = document.createElement('div');
          row.className = 'ritmo-suggestion ritmo-invitation-row';
          row.appendChild(text('span', '', friend.nickname + (friend.online ? ' · en línea' : '')));
          if (invitationStatus !== 'none') {
            var statusLabels = {
              pending: 'Pendiente de aceptación',
              accepted: 'Aceptada',
              rejected: 'Rechazada'
            };
            var badge = text('span', 'ritmo-invite-status is-' + invitationStatus,
              statusLabels[invitationStatus]);
            badge.setAttribute('aria-label', 'Invitación ' + statusLabels[invitationStatus].toLowerCase());
            row.appendChild(badge);
          }
          row.appendChild(button(
            invitationStatus === 'rejected' ? 'Volver a invitar' : 'Invitar a Ritmo',
            function () {
              var control = this;
              control.disabled = true;
              ritmo.inviteUser(friend.username).then(function () {
                setMessage('Invitación enviada a ' + friend.nickname);
              }).catch(function (error) {
                setMessage('No se pudo invitar a ' + friend.nickname + ': ' + error.message);
              }).then(function () { control.disabled = false; });
            },
            'invite-friend-' + index
          ));
          if (invitationStatus === 'pending' || invitationStatus === 'accepted') {
            row.lastChild.disabled = true;
          }
          sentInvitations.appendChild(row);
        });
        panel.appendChild(sentInvitations);
      }

      var currentTrackId = snapshot.currentTrack && snapshot.currentTrack.trackId;
      var currentTrack = currentTrackId && ritmoTrackCache[currentTrackId];
      var nowPlaying = currentTrack ?
        currentTrack.title + ' · ' + (currentTrack.artist || 'Artista desconocido') :
        (currentTrackId ? 'Cargando canción…' : 'Nada en reproducción');
      var nowPlayingElement = text('p', 'ritmo-current-track', '');
      setIconText(nowPlayingElement, snapshot.isPlaying ? 'playing' : 'pause', nowPlaying);
      var nowPlayingCard = document.createElement('section');
      nowPlayingCard.className = 'ritmo-card ritmo-now-playing-card';
      nowPlayingCard.appendChild(text('h3', 'ritmo-subheading', 'Reproducción compartida'));
      var nowPlayingDetails = document.createElement('div');
      nowPlayingDetails.className = 'ritmo-now-playing-details';
      var nowPlayingCover = document.createElement('img');
      nowPlayingCover.className = 'ritmo-track-cover';
      nowPlayingCover.alt = '';
      nowPlayingCover.setAttribute('aria-hidden', 'true');
      setCover(nowPlayingCover, currentTrack && (currentTrack.coverArt || currentTrack.albumId), 240);
      nowPlayingDetails.appendChild(nowPlayingCover);
      var nowPlayingCopy = document.createElement('div');
      nowPlayingCopy.className = 'ritmo-track-copy';
      nowPlayingCopy.appendChild(nowPlayingElement);
      if (currentTrack) {
        setIconText(nowPlayingElement, snapshot.isPlaying ? 'playing' : 'pause',
          currentTrack.title || 'Canción sin título');
        nowPlayingCopy.appendChild(text('span', 'ritmo-track-artist',
          currentTrack.artist || 'Artista desconocido'));
      }
      var progress = document.createElement('div');
      progress.className = 'ritmo-progress';
      var track = text('span', 'ritmo-progress-track', '');
      track.appendChild(text('span', 'ritmo-progress-fill', ''));
      progress.appendChild(track);
      progress.appendChild(text('span', 'ritmo-progress-time', ''));
      progress.hidden = !currentTrackId;
      nowPlayingDetails.appendChild(nowPlayingCopy);
      nowPlayingCard.appendChild(nowPlayingDetails);
      nowPlayingCopy.appendChild(progress);
      panel.appendChild(nowPlayingCard);

      // Rellena título y portada de una canción, consultándola solo una vez.
      function describeTrack(trackId, label, detail, cover) {
        function show(song) {
          label.textContent = song.title || 'Canción sin título';
          detail.textContent = (song.artist || 'Artista desconocido') + detail.getAttribute('data-suffix');
          setCover(cover, song.coverArt || song.albumId, 128);
        }
        if (ritmoTrackCache[trackId]) {
          show(ritmoTrackCache[trackId]);
          return;
        }
        label.textContent = 'Cargando canción…';
        api.getSong(trackId).then(function (song) {
          if (!song) throw new Error('Canción no disponible');
          ritmoTrackCache[trackId] = song;
          show(song);
        }).catch(function () { label.textContent = 'Canción no disponible'; });
      }

      function songRow(parent) {
        var row = document.createElement('div');
        row.className = 'ritmo-song-row';
        var cover = document.createElement('img');
        cover.className = 'ritmo-track-cover ritmo-suggestion-cover';
        cover.alt = '';
        row.appendChild(cover);
        var copy = document.createElement('div');
        copy.className = 'ritmo-track-copy';
        var label = text('strong', 'ritmo-suggestion-title', '');
        var detail = text('span', 'ritmo-track-artist', '');
        copy.appendChild(label);
        copy.appendChild(detail);
        row.appendChild(copy);
        parent.appendChild(row);
        return { row: row, cover: cover, label: label, detail: detail };
      }

      var upNextCard = document.createElement('section');
      upNextCard.className = 'ritmo-card ritmo-up-next-card';
      var upcoming = snapshot.playQueue || [];
      upNextCard.appendChild(text('h3', 'ritmo-subheading', 'A continuación (' + upcoming.length + ')'));
      if (!upcoming.length) {
        upNextCard.appendChild(text('p', 'ritmo-copy', 'No hay más canciones en la cola.'));
      }
      upcoming.slice(0, 8).forEach(function (item) {
        var parts = songRow(upNextCard);
        parts.detail.setAttribute('data-suffix', ' · añadida por ' + displayName(item.addedBy));
        describeTrack(item.trackId, parts.label, parts.detail, parts.cover);
      });

      var searchCard = document.createElement('section');
      searchCard.className = 'ritmo-card ritmo-search-card';
      var guest = snapshot.role === 'guest';
      var actionLabel = !guest ? 'Añadir a la cola' : queueMode === 'open' ? 'Añadir' : 'Pedir';
      searchCard.appendChild(text('h3', 'ritmo-subheading', guest ? 'Pedir una canción' : 'Añadir canciones'));
      var searchForm = document.createElement('form');
      searchForm.className = 'ritmo-search-form';
      var searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.className = 'ritmo-input';
      searchInput.placeholder = 'Título o artista';
      searchInput.value = ritmoSearch.query;
      searchInput.setAttribute('aria-label', 'Buscar canciones para la sala');
      searchInput.setAttribute('data-ritmo-focus', 'room-search');
      searchInput.addEventListener('input', function () { ritmoSearch.query = searchInput.value; });
      var searchSubmit = document.createElement('button');
      searchSubmit.type = 'submit';
      searchSubmit.className = 'ritmo-action';
      searchSubmit.textContent = 'Buscar';
      searchForm.appendChild(searchInput);
      searchForm.appendChild(searchSubmit);
      searchForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var query = searchInput.value.trim();
        if (!query) return;
        var search = ritmoSearch = { query: query, songs: [], message: 'Buscando…' };
        function done() {
          if (search === ritmoSearch && activeSection === 'ritmo') renderRitmo(ritmoSnapshot);
        }
        done();
        api.search(query).then(function (result) {
          search.songs = (result.song || []).slice(0, 8);
          search.message = search.songs.length ? '' : 'No se encontraron canciones.';
          done();
        }).catch(function (error) {
          search.message = 'No se pudo buscar: ' + error.message;
          done();
        });
      });
      searchCard.appendChild(searchForm);
      if (ritmoSearch.message) searchCard.appendChild(text('p', 'ritmo-copy', ritmoSearch.message));
      ritmoSearch.songs.forEach(function (song) {
        var parts = songRow(searchCard);
        setCover(parts.cover, song.coverArt || song.albumId, 128);
        parts.label.textContent = song.title || 'Canción sin título';
        parts.detail.textContent = song.artist || 'Artista desconocido';
        var add = button(actionLabel, function () {
          if (guest) {
            queueTracksOrSuggest([song], 0, true, add);
            return;
          }
          if (SonarisKVPlayer.getCurrentTrack()) SonarisKVPlayer.addToQueue(song);
          else SonarisKVPlayer.playQueue([song], api, 0);
          showToast('Canción añadida a la sala');
          ritmo.poll();
        }, 'room-add-' + song.id);
        parts.row.appendChild(add);
      });
      panel.appendChild(upNextCard);
      panel.appendChild(searchCard);

      if (currentTrackId && !currentTrack) {
        api.getSong(currentTrackId).then(function (track) {
          if (!track) throw new Error('No se encontró la canción actual en Navidrome.');
          ritmoTrackCache[currentTrackId] = track;
          var live = ritmo.getSnapshot();
          if (!items.contains(nowPlayingElement) || !live.active || !live.currentTrack ||
              String(live.currentTrack.trackId) !== String(currentTrackId)) return;
          setIconText(nowPlayingElement, live.isPlaying ? 'playing' : 'pause',
            track.title || 'Canción sin título');
          nowPlayingCopy.appendChild(text('span', 'ritmo-track-artist',
            track.artist || 'Artista desconocido'));
          setCover(nowPlayingCover, track.coverArt || track.albumId, 240);
        }).catch(function (error) {
          if (items.contains(nowPlayingElement)) {
            nowPlayingElement.textContent = 'No se pudo cargar la canción: ' + error.message;
          }
        });
      }

      if (snapshot.role === 'host' && snapshot.suggestions.length) {
        var suggestionsSection = document.createElement('section');
        suggestionsSection.className = 'ritmo-card ritmo-suggestions-card';
        suggestionsSection.appendChild(text('h3', 'ritmo-subheading', 'Sugerencias pendientes'));
        snapshot.suggestions.forEach(function (suggestion, index) {
          var suggestionKey = suggestion.addedBy + '\u0000' +
            (suggestion.requestId || suggestion.trackId);
          var row = document.createElement('div');
          row.className = 'ritmo-suggestion ritmo-pending-suggestion';
          var cover = document.createElement('img');
          cover.className = 'ritmo-track-cover ritmo-suggestion-cover';
          cover.alt = '';
          cover.setAttribute('aria-hidden', 'true');
          var cached = ritmoTrackCache[suggestion.trackId];
          setCover(cover, cached && (cached.coverArt || cached.albumId), 128);
          row.appendChild(cover);
          var details = document.createElement('div');
          details.className = 'ritmo-suggestion-details';
          var label = text('strong', 'ritmo-suggestion-title',
            cached ? (cached.title || 'Canción sin título') : 'Cargando canción…');
          var artistLabel = text('span', 'ritmo-track-artist',
            cached ? (cached.artist || 'Artista desconocido') : '');
          var requester = text('span', 'ritmo-suggestion-requester',
            'Solicitada por ' + displayName(suggestion.addedBy));
          details.appendChild(label);
          details.appendChild(artistLabel);
          details.appendChild(requester);
          row.appendChild(details);
          var accept = button('Añadir a la cola', function () {
            accept.disabled = true;
            ritmo.acceptSuggestion(suggestion).then(function () {
              setMessage('Canción añadida a la cola compartida');
            }).catch(function (error) {
              setMessage('No se pudo añadir la sugerencia: ' + error.message);
              accept.disabled = false;
            });
          }, 'suggestion-' + index);
          var reject = button('Rechazar', function () {
            accept.disabled = true;
            reject.disabled = true;
            ritmo.rejectSuggestion(suggestion).then(function () {
              setMessage('Solicitud rechazada');
            }).catch(function (error) {
              setMessage('No se pudo rechazar la solicitud: ' + error.message);
              accept.disabled = false;
              reject.disabled = false;
            });
          }, 'reject-suggestion-' + index);
          row.appendChild(accept);
          row.appendChild(reject);
          suggestionsSection.appendChild(row);
          if (cached) {
            setCover(cover, cached.coverArt || cached.albumId, 128);
          } else {
            api.getSong(suggestion.trackId).then(function (track) {
              if (!track) throw new Error('Canción no disponible');
              ritmoTrackCache[suggestion.trackId] = track;
              label.textContent = track.title || 'Canción sin título';
              artistLabel.textContent = track.artist || 'Artista desconocido';
              setCover(cover, track.coverArt || track.albumId, 128);
            }).catch(function () {
              label.textContent = 'Canción no disponible';
            });
          }
          accept.setAttribute('data-suggestion-key', suggestionKey);
        });
        panel.appendChild(suggestionsSection);
      }
      if (snapshot.role === 'guest' && snapshot.pending.length) {
        var pendingSection = document.createElement('section');
        pendingSection.className = 'ritmo-card ritmo-pending-card';
        pendingSection.appendChild(text('h3', 'ritmo-subheading', 'Tus sugerencias pendientes'));
        snapshot.pending.forEach(function (suggestion) {
          var parts = songRow(pendingSection);
          parts.detail.setAttribute('data-suffix', ' · esperando al anfitrión');
          describeTrack(suggestion.trackId || suggestion.id, parts.label, parts.detail, parts.cover);
        });
        panel.appendChild(pendingSection);
      }
      var leaveButton = button(snapshot.role === 'host' ? 'Cerrar sala' : 'Salir de Ritmo', function () {
        this.disabled = true;
        ritmo.leave().then(function () { setMessage(''); }).catch(function (error) {
          setMessage('No se pudo salir de Ritmo: ' + error.message);
        });
      }, 'leave');
      leaveButton.classList.add('ritmo-leave-action');
      // Arriba, a mano, sin tener que bajar hasta el final.
      sessionHero.appendChild(leaveButton);
    }

    if (snapshot.error) {
      panel.appendChild(text('p', 'ritmo-error', snapshot.error));
    }
    items.appendChild(panel);
    updateRitmoProgress();
    if (previousFocus) {
      Array.prototype.some.call(items.querySelectorAll('[data-ritmo-focus]'), function (element) {
        if (element.getAttribute('data-ritmo-focus') !== previousFocus) return false;
        if (element.tagName === 'INPUT' && previousValue) {
          element.value = previousValue;
          if (typeof previousSelection === 'number' && element.setSelectionRange) {
            element.setSelectionRange(previousSelection, previousSelection);
          }
        }
        element.focus();
        return true;
      });
    }
  }

  // Mantener pulsada la carátula o el nombre de la cola permite subir o bajar la canción.
  var QUEUE_GRIP = '.queue-track-cover, .queue-track-info';
  var QUEUE_HOLD_MS = 350;
  var QUEUE_SLACK = 8;
  var queueDrag = null;
  var queueDragEndedAt = 0;
  var queueDragReady = false;

  function queueRows(list) {
    return Array.prototype.slice.call(list.querySelectorAll('.queue-row'));
  }

  function queueScroller(node) {
    for (; node && node !== document.documentElement; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 1 &&
          /(auto|scroll)/.test(window.getComputedStyle(node).overflowY)) return node;
    }
    return document.documentElement;
  }

  // Se mueven las vecinas: la que está bajo el dedo nunca sale del documento.
  function placeQueueRow() {
    var row = queueDrag.row;
    var list = queueDrag.list;
    var y = queueDrag.y;
    function middle(node) {
      var box = node.getBoundingClientRect();
      return box.top + box.height / 2;
    }
    var previous = row.previousElementSibling;
    while (previous && !previous.classList.contains('is-current') && y < middle(previous)) {
      list.insertBefore(previous, row.nextSibling);
      previous = row.previousElementSibling;
    }
    var next = row.nextElementSibling;
    while (next && y > middle(next)) {
      list.insertBefore(next, row);
      next = row.nextElementSibling;
    }
  }

  // Cerca de los bordes la cola avanza sola.
  function followQueueDrag() {
    if (!queueDrag) return;
    var scroller = queueDrag.scroller;
    var page = scroller === document.documentElement;
    var box = page ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    if (queueDrag.y < box.top + 56) scroller.scrollTop -= 8;
    else if (queueDrag.y > box.bottom - 56) scroller.scrollTop += 8;
    placeQueueRow();
    queueDrag.frame = window.requestAnimationFrame(followQueueDrag);
  }

  function liftQueueRow() {
    if (!queueDrag || queueDrag.active) return;
    queueDrag.active = true;
    queueDrag.row.classList.add('is-dragging');
    queueDrag.scroller = queueScroller(queueDrag.list);
    queueDrag.frame = window.requestAnimationFrame(followQueueDrag);
  }

  function endQueueDrag(save) {
    var drag = queueDrag;
    if (!drag) return;
    if (drag.active) placeQueueRow();
    queueDrag = null;
    window.clearTimeout(drag.timer);
    window.cancelAnimationFrame(drag.frame);
    document.removeEventListener('pointermove', moveQueueDrag);
    document.removeEventListener('pointerup', dropQueueDrag);
    document.removeEventListener('pointercancel', cancelQueueDrag);
    document.removeEventListener('keydown', escapeQueueDrag, true);
    if (!drag.active) return;
    queueDragEndedAt = Date.now();
    drag.row.classList.remove('is-dragging');
    var from = Number(drag.row.getAttribute('data-index'));
    var to = drag.first + queueRows(drag.list).indexOf(drag.row);
    if (save && from !== to) {
      SonarisKVPlayer.moveInQueue(from, to);
      return;
    }
    queueRows(drag.list).sort(function (a, b) {
      return a.getAttribute('data-index') - b.getAttribute('data-index');
    }).forEach(function (row) { drag.list.appendChild(row); });
  }

  function moveQueueDrag(event) {
    if (!queueDrag || event.pointerId !== queueDrag.pointer) return;
    if (queueDrag.mouse && event.buttons === 0) {
      endQueueDrag(true);
      return;
    }
    queueDrag.y = event.clientY;
    if (queueDrag.active) return;
    if (Math.abs(event.clientX - queueDrag.startX) <= QUEUE_SLACK &&
        Math.abs(event.clientY - queueDrag.startY) <= QUEUE_SLACK) return;
    // Con el ratón, arrastrar basta; con el dedo, moverse antes de tiempo es desplazar la lista.
    if (queueDrag.mouse) liftQueueRow();
    else endQueueDrag(false);
  }

  function dropQueueDrag(event) {
    if (queueDrag && event.pointerId === queueDrag.pointer) endQueueDrag(true);
  }

  function cancelQueueDrag(event) {
    if (queueDrag && event.pointerId === queueDrag.pointer) endQueueDrag(false);
  }

  function escapeQueueDrag(event) {
    if (event.key !== 'Escape' || !queueDrag || !queueDrag.active) return;
    event.preventDefault();
    event.stopPropagation();
    endQueueDrag(false);
  }

  function watchQueueDrag(list) {
    if (queueDragReady) return;
    queueDragReady = true;
    function grip(target) {
      return target && target.closest ? target.closest(QUEUE_GRIP) : null;
    }
    list.addEventListener('pointerdown', function (event) {
      if (queueDrag || event.button !== 0 || !grip(event.target) || SonarisKVPlayer.isPlaybackLocked()) return;
      var row = grip(event.target).closest('.queue-row');
      if (!row || row.classList.contains('is-current')) return;
      var mouse = event.pointerType === 'mouse';
      if (mouse) event.preventDefault();
      queueDrag = {
        list: list, row: row, pointer: event.pointerId, mouse: mouse, active: false,
        first: Number(queueRows(list)[0].getAttribute('data-index')),
        startX: event.clientX, startY: event.clientY, y: event.clientY
      };
      queueDrag.timer = window.setTimeout(liftQueueRow, QUEUE_HOLD_MS);
      document.addEventListener('pointermove', moveQueueDrag);
      document.addEventListener('pointerup', dropQueueDrag);
      document.addEventListener('pointercancel', cancelQueueDrag);
      document.addEventListener('keydown', escapeQueueDrag, true);
    });
    // Con la canción levantada, el dedo la mueve a ella y no a la lista.
    list.addEventListener('touchmove', function (event) {
      if (queueDrag && queueDrag.active) event.preventDefault();
    }, { passive: false });
    list.addEventListener('contextmenu', function (event) {
      if (grip(event.target)) event.preventDefault();
    });
    // Al soltar no debe contar como un toque, que saltaría a esa canción.
    // En «window» para llegar antes que quien escucha los toques en el documento.
    window.addEventListener('click', function (event) {
      if (Date.now() - queueDragEndedAt > 400 || !list.contains(event.target) || !grip(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);
  }

  function renderQueue(tracks, currentIndex) {
    var queueCount = document.getElementById('queue-count');
    if (queueCount) queueCount.textContent = String(tracks.length);
    var queueItems = document.getElementById('queue-items');
    // Si la cola cambia a media maniobra, se suelta.
    endQueueDrag(false);
    watchQueueDrag(queueItems);
    queueItems.textContent = '';
    // La cola empieza en la canción que suena; las anteriores siguen disponibles con "anterior".
    var first = Math.max(0, currentIndex);
    tracks.forEach(function (track, index) {
      if (index < first) return;
      var row = document.createElement('div');
      row.className = 'queue-row' + (index === currentIndex ? ' is-current' : '');
      row.setAttribute('data-index', String(index));
      var cover = document.createElement('img');
      cover.className = 'queue-track-cover';
      cover.draggable = false;
      cover.alt = '';
      cover.setAttribute('aria-hidden', 'true');
      setCover(cover, track.coverArt || track.albumId, 72);
      row.appendChild(cover);
      var information = document.createElement('div');
      information.className = 'queue-track-info';
      var name = document.createElement('span');
      name.className = 'queue-track-name';
      var trackTitle = track.title || 'Canción sin título';
      if (index === currentIndex) setIconText(name, 'playing', trackTitle);
      else name.textContent = trackTitle;
      information.appendChild(name);
      if (track.artist) {
        var artist = document.createElement('span');
        artist.className = 'queue-track-artist';
        artist.textContent = track.artist;
        information.appendChild(artist);
      }
      row.appendChild(information);
      [['move-up', index - 1, 'Mover hacia arriba'],
        ['move-down', index + 1, 'Mover hacia abajo']].forEach(function (control) {
        var move = document.createElement('button');
        move.type = 'button';
        setIcon(move, control[0]);
        move.setAttribute('aria-label', control[2]);
        // La que suena no se mueve y ninguna puede colocarse por encima de ella.
        move.disabled = SonarisKVPlayer.isPlaybackLocked() || index === currentIndex ||
          control[1] <= currentIndex || control[1] < 0 || control[1] >= tracks.length;
        move.addEventListener('click', function () { SonarisKVPlayer.moveInQueue(index, control[1]); });
        row.appendChild(move);
      });
      var remove = document.createElement('button');
      remove.type = 'button';
      setIcon(remove, 'remove');
      remove.setAttribute('aria-label', 'Quitar de la cola');
      remove.disabled = SonarisKVPlayer.isPlaybackLocked();
      remove.addEventListener('click', function () { SonarisKVPlayer.removeFromQueue(index); });
      row.appendChild(remove);
      queueItems.appendChild(row);
    });
    markPlayingRows();
    if (!tracks.length) {
      var empty = document.createElement('p');
      empty.className = 'card-subtitle';
      empty.textContent = 'La cola está vacía.';
      queueItems.appendChild(empty);
    }
  }

  function showError(error) {
    if (window.console && typeof window.console.error === 'function') {
      window.console.error('No se pudo cargar el contenido de Navidrome.', error);
    }
    setMessage('No se pudo cargar el contenido. Comprueba la conexión con Navidrome.');
  }

  function showSectionFrame(section) {
    activeSection = section;
    // Cada sección tiene su color en la hoja de estilos.
    appShell.setAttribute('data-section', section);
    document.documentElement.setAttribute('data-section', section);
    activePlaylist = null;
    libraryHeading.hidden = section === 'home';
    // La barra de secciones ya dice dónde estás: el título no se repite a la vista.
    libraryHeading.classList.add('is-section');
    backButton.hidden = true;
    createPlaylistButton.hidden = section !== 'playlists';
    clearDetail();
    clearItems();
    items.classList.toggle('is-home', section === 'home');
    items.classList.toggle('is-list', section === 'favorites' || section === 'playlists');
    items.classList.toggle('is-albums', section === 'albums');
    items.classList.toggle('is-artists', section === 'artists');
    items.classList.toggle('is-settings', section === 'settings');
    items.classList.toggle('is-search', section === 'search');
    items.classList.toggle('is-ritmo', section === 'ritmo');
    items.classList.toggle('is-social', section === 'social');
    items.classList.toggle('is-listen', section === 'listen' || section === 'wrapped');
    items.classList.remove('is-search-results');
    setMessage('Cargando…');
  }

  function loadSection(section, restoreRoute) {
    // Un aviso rezagado puede llegar después de desconectar.
    if (!api) return;
    armedConfirm = '';
    if (section !== 'home') stopHomeFeatureRotation();
    SonarisScrollMemory.leave();
    // Al salir de una pestaña se guarda lo que tenía abierto.
    if (SonarisTabMemory.group(section) !== SonarisTabMemory.group(activeSection)) {
      tabMemory.keep(activeSection, currentRoute, routeHistory);
    }
    navigationGeneration += 1;
    var generation = navigationGeneration;
    if (!restoreRoute) {
      routeHistory = [];
      currentRoute = { type: 'section', section: section };
    }
    showSectionFrame(section);
    var loader;
    if (section === 'home') {
      loader = loadHome(generation);
    } else if (section === 'albums') {
      title.textContent = 'Todos los álbumes';
      loader = api.getAlbums().then(function (albums) {
        if (generation !== navigationGeneration) return;
        albums.forEach(function (album) { albumCard(album, items); });
        setMessage(albums.length ? plural(albums.length, 'álbum', 'álbumes') + ' en tu biblioteca' :
          'No se encontraron álbumes.');
      });
    } else if (section === 'artists') {
      title.textContent = 'Artistas';
      loader = api.getArtists().then(function (groups) {
        if (generation !== navigationGeneration) return;
        groups.forEach(function (group) {
          (group.artist || []).forEach(function (artist) { artistCard(artist, items); });
        });
        setMessage('');
      });
    } else if (section === 'search') {
      title.textContent = 'Buscar';
      libraryHeading.classList.remove('is-section');
      renderRecentSearches();
      loader = Promise.resolve();
    } else if (section === 'settings') {
      title.textContent = 'Ajustes';
      libraryHeading.classList.remove('is-section');
      SonarisSettingsView.render(items, {
        username: api.username,
        serverUrl: api.serverUrl,
        logout: function () { document.getElementById('disconnect-button').click(); }
      });
      setMessage('');
      loader = Promise.resolve();
    } else if (section === 'wrapped') {
      title.textContent = 'Wrapped';
      loader = listenView.loadWrapped(generation);
    } else if (section === 'listen') {
      title.textContent = 'Sonaris Listen';
      loader = listenView.loadListen(generation);
    } else if (section === 'ritmo') {
      title.textContent = 'Ritmo · Escucha compartida';
      renderRitmo(ritmo ? ritmo.getSnapshot() : ritmoSnapshot);
      setMessage('');
      loader = ritmo ? ritmo.refreshInvites().then(function (snapshot) {
        ritmoSnapshot = snapshot;
        if (generation === navigationGeneration) renderRitmo(snapshot);
      }) : Promise.resolve();
    } else if (section === 'social') {
      title.textContent = 'Social · Amigos';
      renderSocial(social ? social.getSnapshot() : socialSnapshot);
      setMessage('');
      loader = social ? social.refresh() : Promise.reject(new Error('El perfil social no está disponible.'));
    } else if (section === 'playlists') {
      title.textContent = 'Listas';
      items.classList.add('is-list');
      loader = Promise.all([
        getOwnedPlaylists(),
        api.getStarred(),
        getCommunityPlaylists()
      ]).then(function (results) {
        if (generation !== navigationGeneration) return;
        var playlists = results[0] || [];
        var starred = results[1] || { song: [], album: [] };
        var communityPlaylists = results[2] || [];

        playlistsView.render([{
          key: 'playlists', label: 'Mis playlists', title: 'Mis playlists',
          listClass: 'library-items-list-grid', emptyText: 'No hay playlists creadas.',
          fill: function (list) {
            playlists.forEach(function (playlist) { playlistCard(playlist, list); });
          }
        }, {
          key: 'community-playlists', label: 'Comunidad', title: 'Playlists de la comunidad',
          listClass: 'library-items-list-grid', emptyText: 'No hay playlists musicales de otros usuarios.',
          fill: function (list) {
            communityPlaylists.forEach(function (playlist) { playlistCard(playlist, list, false, true); });
          }
        }, {
          key: 'favorite-songs', label: 'Canciones favoritas', title: 'Canciones favoritas',
          listClass: 'lists-favorite-songs-grid', emptyText: 'Aún no tienes canciones favoritas.',
          fill: function (list) {
            var songs = starred.song || [];
            songs.forEach(function (song, index) { trackRow(song, '', songs, index, null, list); });
          }
        }, {
          key: 'favorite-albums', label: 'Álbumes favoritos', title: 'Álbumes favoritos',
          listClass: 'library-items-card-grid', emptyText: 'Aún no tienes álbumes favoritos.',
          fill: function (list) {
            (starred.album || []).forEach(function (album) { albumCard(album, list); });
          }
        }]);

        var returnButton = null;
        Array.prototype.some.call(items.querySelectorAll('.playlist-open'), function (button) {
          if (button.getAttribute('data-playlist-id') === String(returnPlaylistId)) {
            returnButton = button;
            return true;
          }
          return false;
        });
        if (returnButton) returnButton.focus();
        returnPlaylistId = null;
        setMessage('');
      });
    } else {
      title.textContent = 'Descubrir';
      loader = loadDiscovery(generation);
    }
    loader.then(function () {
      if (generation !== navigationGeneration) return;
      if (restoreRoute && section !== 'playlists') {
        var tabs = document.querySelectorAll('.tab');
        var tabToFocus = null;
        Array.prototype.some.call(tabs, function (tab) {
          if (tab.dataset.section !== section) return false;
          tabToFocus = tab;
          return true;
        });
        if (tabToFocus) tabToFocus.focus();
      }
      SonarisScrollMemory.enter('section:' + section);
    }).catch(function (error) {
      if (generation === navigationGeneration) showError(error);
    });
  }

  function openRoute(route) {
    if (route.type === 'album') openAlbum(route.album, false);
    else if (route.type === 'artist') openArtist(route.artist, false);
    else if (route.type === 'playlist') openPlaylist(route.id, false);
    else if (route.type === 'search') search(route.query, false);
    else if (route.type === 'genre') openGenre(route.genre, false);
  }

  function selectSection(section) {
    var saved = SonarisTabMemory.group(section) !== SonarisTabMemory.group(activeSection) ?
      tabMemory.get(section) : null;
    if (!saved || saved.route.type === 'section') {
      // Tocar la sección en la que ya estás sube arriba.
      var again = currentRoute.type === 'section' && currentRoute.section === section;
      if (again) window.scrollTo(0, 0);
      loadSection(saved ? saved.section : section);
      return;
    }
    stopHomeFeatureRotation();
    SonarisScrollMemory.leave();
    tabMemory.keep(activeSection, currentRoute, routeHistory);
    routeHistory = saved.history;
    currentRoute = { type: 'section', section: saved.section };
    showSectionFrame(saved.section);
    openRoute(saved.route);
  }

  function openNowPlaying() {
    if (window.SonarisShell) window.SonarisShell.openPlayer();
  }

  function renderSearch(result) {
    libraryHeading.hidden = false;
    libraryHeading.classList.remove('is-section');
    clearItems();
    items.classList.remove('is-home');
    items.classList.remove('is-list');
    items.classList.remove('is-now-playing');
    items.classList.remove('is-ritmo');
    items.classList.remove('is-social');
    items.classList.add('is-search-results');
    clearDetail();
    backButton.hidden = false;
    title.textContent = 'Resultados de búsqueda';
    var songs = result.song || [];
    var albums = result.album || [];
    var artists = result.artist || [];
    // Las canciones de un género usan esta misma vista, pero no son una búsqueda.
    var fromSearch = currentRoute.type === 'search';
    function remember(type, item, selector) {
      if (!fromSearch) return;
      var added = items.lastChild;
      var targets = selector ? added.querySelectorAll(selector) : [added];
      Array.prototype.forEach.call(targets, function (target) {
        target.addEventListener('click', function () {
          SonarisSearchHistory.add(api.serverUrl, api.username, type, item);
        });
      });
    }
    albums.forEach(function (album) {
      albumCard(album, items);
      remember('album', album);
    });
    songs.forEach(function (song) {
      trackRow(song);
      remember('song', song, '.track-title-link, .track-play');
    });
    artists.forEach(function (artist) {
      artistCard(artist, items);
      remember('artist', artist);
    });
    var count = songs.length + albums.length + artists.length;
    setMessage(count ? plural(count, 'resultado', 'resultados') : 'No se encontraron resultados.');
  }

  function recentSearchRow(entry, list) {
    var item = entry.item;
    var name = item.name || item.title || 'Sin título';
    var detail = entry.type === 'artist' ? 'Artista' :
      (entry.type === 'album' ? 'Álbum' : 'Canción') + (item.artist ? ' · ' + item.artist : '');
    var row = document.createElement('div');
    row.className = 'recent-search';
    var open = document.createElement('button');
    open.type = 'button';
    open.className = 'recent-search-open';
    var image = document.createElement('img');
    image.className = 'recent-search-cover' + (entry.type === 'artist' ? ' is-artist' : '');
    if (entry.type === 'artist') setCover(image, item.coverArt, 160, item.artistImageUrl);
    else setCover(image, item.coverArt || item.albumId || item.id, 160);
    var copy = document.createElement('span');
    copy.className = 'recent-search-copy';
    [['card-title', name], ['card-subtitle', detail]].forEach(function (line) {
      var span = document.createElement('span');
      span.className = line[0];
      span.textContent = line[1];
      copy.appendChild(span);
    });
    open.appendChild(image);
    open.appendChild(copy);
    open.addEventListener('click', function () {
      SonarisSearchHistory.add(api.serverUrl, api.username, entry.type, item);
      if (entry.type === 'artist') openArtist(item);
      else if (entry.type === 'album') openAlbum(item);
      else queueTracksOrSuggest([item], 0, true, open);
    });
    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'recent-search-remove';
    remove.textContent = '×';
    remove.setAttribute('aria-label', 'Quitar de las búsquedas recientes: ' + name);
    remove.addEventListener('click', function () {
      SonarisSearchHistory.remove(api.serverUrl, api.username, entry.type, item.id);
      renderRecentSearches();
    });
    row.appendChild(open);
    row.appendChild(remove);
    list.appendChild(row);
  }

  function renderRecentSearches() {
    var entries = SonarisSearchHistory.read(api.serverUrl, api.username);
    clearItems();
    setMessage(entries.length ? '' : 'Canciones, álbumes y artistas de tu biblioteca.');
    if (!entries.length) return;
    var section = document.createElement('section');
    section.className = 'recent-searches';
    var heading = document.createElement('div');
    heading.className = 'home-section-heading';
    var label = document.createElement('h2');
    label.textContent = 'Búsquedas recientes';
    var clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'home-view-all';
    clear.textContent = 'Borrar todo';
    clear.addEventListener('click', function () {
      SonarisSearchHistory.clear(api.serverUrl, api.username);
      renderRecentSearches();
    });
    heading.appendChild(label);
    heading.appendChild(clear);
    section.appendChild(heading);
    var list = document.createElement('div');
    list.className = 'recent-search-list';
    entries.forEach(function (entry) { recentSearchRow(entry, list); });
    section.appendChild(list);
    items.appendChild(section);
  }

  function search(query, pushHistory) {
    if (!api || !query.trim()) return;
    var revision = ++searchRevision;
    if (pushHistory === false && libraryQuery.value.trim() !== query.trim()) libraryQuery.value = query;
    SonarisScrollMemory.leave();
    var route = enterRoute({ type: 'search', query: query.trim() }, pushHistory);
    var generation = ++navigationGeneration;
    setMessage('Buscando…');
    api.search(query.trim()).then(function (result) {
      if (revision !== searchRevision || generation !== navigationGeneration) return;
      delete route.undo;
      renderSearch(result);
      SonarisScrollMemory.enter('search:' + route.query);
    }).catch(function (error) {
      if (revision === searchRevision && generation === navigationGeneration) failRoute(route, error);
    });
  }

  function openGenre(genre, pushHistory) {
    genre = typeof genre === 'string' ? genre.trim() : '';
    if (!genre) return;
    SonarisScrollMemory.leave();
    var route = enterRoute({ type: 'genre', genre: genre }, pushHistory);
    var generation = ++navigationGeneration;
    document.getElementById('search-query').value = genre;
    backButton.hidden = false;
    backButton.focus();
    setMessage('Cargando canciones del género ' + genre + '…');
    api.getSongsByGenre(genre).then(function (songs) {
      if (generation !== navigationGeneration) return;
      delete route.undo;
      renderSearch({ song: songs });
      title.textContent = 'Género: ' + genre;
      setMessage(songs.length ? plural(songs.length, 'canción', 'canciones') + ' en este género.' :
        'No hay canciones disponibles para este género.');
      SonarisScrollMemory.enter('genre:' + genre);
    }).catch(function (error) {
      if (generation !== navigationGeneration) return;
      failRoute(route, error);
      if (currentRoute.type === 'section') backButton.hidden = true;
    });
  }

  passwordToggle.addEventListener('click', function () {
    var revealing = passwordInput.type === 'password';
    passwordInput.type = revealing ? 'text' : 'password';
    passwordToggle.setAttribute('aria-pressed', String(revealing));
    passwordToggle.setAttribute('aria-label', revealing ? 'Ocultar contraseña' : 'Mostrar contraseña');
    passwordToggle.querySelector('.connect-password-eye').src =
      'assets/icons/' + (revealing ? 'eye-off' : 'eye') + '.svg?v=3';
  });

  rememberSessionButton.addEventListener('click', function () {
    var enableRemember = !isRememberSessionEnabled();
    connectError.textContent = '';
    if (!enableRemember) {
      var clearError = SonarisLoginStorage.clear();
      if (clearError) {
        logLoginStorageError(clearError);
        connectError.textContent = 'No se pudo borrar la sesión guardada en este dispositivo.';
        return;
      }
      rememberedLogin.credentials = null;
    }
    setRememberSessionEnabled(enableRemember);
  });

  connectForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var restoringSession = isRestoringSession;
    isRestoringSession = false;
    var data = new FormData(connectForm);
    var serverUrl = String(data.get('serverUrl') || '').trim().replace(/\/+$/, '');
    var username = String(data.get('username') || '').trim();
    var password = String(data.get('password') || '');
    var shouldRememberSession = isRememberSessionEnabled();
    var session = !password && shouldRememberSession ?
      SonarisLoginStorage.readSession({ serverUrl: serverUrl, username: username }) : null;
    var storageError = null;
    connectError.textContent = '';
    socialProfileSetup.hidden = true;
    connectForm.hidden = false;
    if (!/^https?:\/\//i.test(serverUrl)) {
      connectError.textContent = 'La dirección debe comenzar con http:// o https://';
      return;
    }
    try {
      var parsedServerUrl = new URL(serverUrl);
      if (!parsedServerUrl.hostname || parsedServerUrl.username || parsedServerUrl.password ||
          parsedServerUrl.search || parsedServerUrl.hash) {
        connectError.textContent = 'La URL del servidor no puede incluir credenciales, parámetros ni fragmentos.';
        return;
      }
    } catch (urlError) {
      connectError.textContent = 'La URL del servidor no es válida.';
      return;
    }
    if (!password && !session) {
      connectError.textContent = 'Introduce tu contraseña.';
      return;
    }
    if (codes) codes.close();
    api = new SubsonicApi({ serverUrl: serverUrl, username: username, password: password, session: session });
    currentUserIsAdmin = false;
    setStatus('Conectando…');
    connectForm.querySelector('button[type="submit"]').disabled = true;
    rememberSessionButton.disabled = true;
    api.ping().then(function () {
      var connectedApi = api;
      var listenReady = SonarisListen.setIdentity(serverUrl, username, function () {
        return connectedApi.sessionProof();
      });
      var adminRoleRequest = connectedApi.getUser(username).then(function (user) {
        currentUserIsAdmin = Boolean(user && user.adminRole === true);
      }).catch(function (error) {
        currentUserIsAdmin = false;
        if (window.console && typeof window.console.warn === 'function') {
          window.console.warn('No se pudo confirmar el rol de administrador; se omite la sección comunitaria.', error);
        }
      });
      ritmo = SonarisKVRitmo.create({
        api: connectedApi,
        listen: SonarisListen,
        player: SonarisKVPlayer,
        username: username,
        onChange: handleRitmoChange,
        onNotice: showToast
      });
      social = SonarisKVSocial.create({
        api: connectedApi,
        listen: SonarisListen,
        player: SonarisKVPlayer,
        username: username,
        onChange: handleSocialChange
      });
      socialSearchQuery = '';
      // Social vive en Listen: se le da un momento para conectar sin frenar la entrada.
      var listenSoon = Promise.race([
        Promise.resolve(listenReady).catch(function () {}),
        new Promise(function (resolve) { window.setTimeout(resolve, 6000); })
      ]);
      return Promise.all([adminRoleRequest, listenSoon]).then(function () {
        return social.initialize();
      }).then(function () {
        if (!shouldRememberSession) return null;
        storageError = SonarisLoginStorage.save({
          serverUrl: serverUrl,
          username: username
        });
        if (storageError) return null;
        rememberedLogin.credentials = {
          serverUrl: serverUrl,
          username: username
        };
        storageError = SonarisLoginStorage.saveSession(
          { serverUrl: serverUrl, username: username }, session || connectedApi.sessionProof());
        return null;
      }).then(function () {
        setStatus('Preparando tu biblioteca…');
        // El inicio automático entra directo, sin la intro de imágenes.
        if (restoringSession) return null;
        return getWelcomeGalleryItems(connectedApi).then(function (candidates) {
          var allCandidates = candidates.concat(localWelcomeGalleryItems);
          var seen = {};
          allCandidates = allCandidates.filter(function (candidate) {
            if (seen[candidate.key]) return false;
            seen[candidate.key] = true;
            return true;
          });
          return startWelcomeGallery(allCandidates);
        }).then(function (hasGalleryImage) {
          if (!hasGalleryImage) return;
          return new Promise(function (resolve) { window.setTimeout(resolve, 3900); });
        }).catch(function (galleryError) {
          logWelcomeGalleryError('Navidrome', galleryError);
          return startWelcomeGallery(localWelcomeGalleryItems);
        });
      }).then(function () {
        stopWelcomeGallery(true);
        if (storageError) logLoginStorageError(storageError);
        if (socialSnapshot.ready && !socialSnapshot.hasProfile) {
          socialProfileNickname.value = socialSnapshot.suggestedNickname || '';
          if (socialSnapshot.suggestedNickname) {
            socialProfileError.textContent = 'Tu nick anterior ya está en uso. Elige otro.';
          }
          finishRestoring();
          connectForm.hidden = true;
          connectGallery.hidden = true;
          connectView.classList.remove('has-connect-gallery');
          socialProfileSetup.hidden = false;
          setStatus('Conectado · Elige tu nick');
          socialProfileNickname.focus();
          return;
        }
        enterConnectedLibrary(storageError);
      });
    }).catch(function (connectionError) {
      finishRestoring();
      stopWelcomeGallery(true);
      if (social) {
        social.close().catch(function (error) {
          if (window.console && typeof window.console.warn === 'function') {
            window.console.warn('No se pudo cerrar el perfil social tras un error.', error);
          }
        });
        social = null;
      }
      if (ritmo) {
        ritmo.close().catch(function (error) {
          if (window.console && typeof window.console.warn === 'function') {
            window.console.warn('No se pudo cerrar Ritmo tras un error.', error);
          }
        });
        ritmo = null;
      }
      if (codes) codes.close();
      api = null;
      currentUserIsAdmin = false;
      socialSnapshot = { ready: false, hasProfile: false, users: [], error: '' };
      ritmoSnapshot = { active: false, role: 'none', error: '' };
      startWelcomeGallery(localWelcomeGalleryItems);
      connectError.textContent = restoringSession ?
        'No se pudo restaurar la sesión. Comprueba la conexión e inténtalo de nuevo.' :
        connectionError.message + ' Comprueba la URL, el usuario y el acceso CORS del servidor.';
      setStatus('Sin conexión');
      if (restoringSession) serverInput.focus();
    }).then(function () {
      connectForm.querySelector('button[type="submit"]').disabled = false;
      rememberSessionButton.disabled = false;
    });
  });

  socialProfileForm.addEventListener('submit', function (event) {
    event.preventDefault();
    socialProfileError.textContent = '';
    socialProfileSubmit.disabled = true;
    socialProfileBack.disabled = true;
    social.createProfile(socialProfileNickname.value).then(function () {
      enterConnectedLibrary(null);
    }).catch(function (error) {
      socialProfileError.textContent = error.message;
      socialProfileNickname.focus();
    }).then(function () {
      socialProfileSubmit.disabled = false;
      socialProfileBack.disabled = false;
    });
  });

  socialProfileBack.addEventListener('click', function () {
    if (social) {
      social.close().catch(function (error) {
        if (window.console && typeof window.console.warn === 'function') {
          window.console.warn('No se pudo cerrar el perfil social al volver al acceso.', error);
        }
      });
      social = null;
    }
    if (ritmo) {
      ritmo.close().catch(function (error) {
        if (window.console && typeof window.console.warn === 'function') {
          window.console.warn('No se pudo cerrar Ritmo al volver al acceso.', error);
        }
      });
      ritmo = null;
    }
    if (codes) codes.close();
    api = null;
    currentUserIsAdmin = false;
    socialSnapshot = { ready: false, hasProfile: false, users: [], error: '' };
    ritmoSnapshot = { active: false, role: 'none', error: '' };
    socialProfileSetup.hidden = true;
    connectForm.hidden = false;
    startWelcomeGallery(localWelcomeGalleryItems);
    setStatus('Sin conexión');
    serverInput.focus();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden || !social) return;
    social.publishPresence().catch(function (error) {
      showError(error);
    });
    social.refresh().catch(function (error) {
      showError(error);
    });
  });

  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      document.querySelectorAll('.tab').forEach(function (item) { item.classList.remove('is-active'); });
      tab.classList.add('is-active');
      // Listas, Álbumes y Artistas llevan siempre a su lista.
      if (tab.closest('.library-segments')) loadSection(tab.dataset.section);
      else selectSection(tab.dataset.section);
    });
  });

  function openNowPlayingFromControl(event) {
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    if (event.type === 'keydown') event.preventDefault();
    openNowPlaying();
  }
  ['player-cover', 'player-title'].forEach(function (id) {
    var control = document.getElementById(id);
    control.addEventListener('click', openNowPlayingFromControl);
    control.addEventListener('keydown', openNowPlayingFromControl);
  });

  var libraryQuery = document.getElementById('search-query');
  var searchTimer = null;
  var searchRevision = 0;

  function typeSearch(event) {
    window.clearTimeout(searchTimer);
    searchRevision += 1;
    if (!api || event.isComposing) return;
    var query = libraryQuery.value.trim();
    var generation = navigationGeneration;
    var client = api;
    if (!query) {
      if (currentRoute.type === 'search') loadSection('search');
      return;
    }
    searchTimer = window.setTimeout(function () {
      if (api === client && generation === navigationGeneration && libraryQuery.value.trim() === query) {
        search(query, currentRoute.type !== 'search' || Boolean(currentRoute.undo));
      }
    }, 250);
  }

  libraryQuery.addEventListener('input', typeSearch);
  libraryQuery.addEventListener('compositionend', typeSearch);
  document.getElementById('search-form').addEventListener('submit', function (event) {
    event.preventDefault();
    window.clearTimeout(searchTimer);
    if (libraryQuery.value.trim()) search(libraryQuery.value, currentRoute.type !== 'search' || Boolean(currentRoute.undo));
    else showRecentSearches();
  });

  function showRecentSearches() {
    if (api && !libraryQuery.value.trim() &&
        !(activeSection === 'search' && currentRoute.type === 'section')) loadSection('search');
  }

  createPlaylistButton.addEventListener('click', function () { openPlaylistEditor(); });
  document.getElementById('playlist-editor-cancel').addEventListener('click', function () {
    closePlaylistEditor();
  });
  document.getElementById('playlist-editor-save').addEventListener('click', savePlaylist);
  document.getElementById('playlist-delete-cancel').addEventListener('click', function () {
    document.getElementById('playlist-delete-confirm').hidden = true;
    pendingDeletePlaylist = null;
  });
  document.getElementById('playlist-delete-submit').addEventListener('click', confirmDeletePlaylist);
  document.getElementById('playlist-picker-close').addEventListener('click', closePlaylistPicker);
  document.getElementById('playlist-picker-confirm').addEventListener('click', addPickedSong);
  SonarisKVPlayer.setStateListener(function (state) {
    // Un invitado de Ritmo sigue la cola del anfitrión: esa no es la suya.
    if (api && !isRitmoGuest()) SonarisPlaybackStore.save(api.serverUrl, api.username, state);
  });
  SonarisListen.onStatus(function (status) {
    if (status.configured) updateProbeTargets();
  });
  SonarisKVPlayer.setQueueListener(renderQueue);
  SonarisKVPlayer.setPlayStateListener(markPlayingRows);
  SonarisKVPlayer.setPlaybackListener(function () {
    markPlayingRows();
    if (social) {
      social.publishPresence().catch(function (error) {
        if (window.console && typeof window.console.warn === 'function') {
          window.console.warn('No se pudo actualizar la escucha compartida.', error);
        }
      });
    }
  });
  SonarisKVPlayer.setContextHandler(function (type, id, name) {
    if (window.SonarisShell) window.SonarisShell.closePlayer();
    if (type === 'artist') openArtist({ id: id, name: name });
    else if (type === 'album') openAlbum({ id: id, name: name });
  });

  window.addEventListener('pagehide', function (event) {
    // Si iOS solo guarda la página (bfcache), la sala sigue viva.
    if (!ritmo || (event && event.persisted)) return;
    var closingRitmo = ritmo;
    ritmo = null;
    closingRitmo.close().catch(function (error) {
      if (window.console && typeof window.console.warn === 'function') {
        window.console.warn('No se pudo cerrar Ritmo al salir de la aplicación.', error);
      }
    });
  });

  backButton.addEventListener('click', function () {
    navigateBack();
  });

  document.getElementById('disconnect-button').addEventListener('click', function () {
    var keepCredentials = isRememberSessionEnabled();
    var sessionCredentials = keepCredentials && api ? {
      serverUrl: api.serverUrl,
      username: api.username
    } : null;
    stopHomeFeatureRotation();
    stopWelcomeGallery(true);
    SonarisScrollMemory.leave();
    if (ritmo) {
      ritmo.close().catch(function (error) {
        if (window.console && typeof window.console.error === 'function') {
          window.console.error('No se pudo cerrar Ritmo al desconectar.', error);
        }
      });
      ritmo = null;
    }
    if (social) {
      social.close().catch(function (error) {
        if (window.console && typeof window.console.error === 'function') {
          window.console.error('No se pudo cerrar el perfil social al desconectar.', error);
        }
      });
      social = null;
    }
    ritmoSnapshot = { active: false, role: 'none', error: '' };
    socialSnapshot = { ready: false, hasProfile: false, users: [], error: '' };
    socialSearchQuery = '';
    ritmoSearch = { query: '', songs: [], message: '' };
    updateRitmoBadge();
    updateSocialBadge();
    ritmoTrackCache = Object.create(null);
    artworkSearches = {};
    armedConfirm = '';
    SonarisKVPlayer.stop();
    if (SonarisKVPlayer.sleepTimer) SonarisKVPlayer.sleepTimer.cancel();
    if (window.SonarisShell) window.SonarisShell.disconnected();
    SonarisListen.setIdentity(null, null);
    listenView.reset();
    playlistsView.reset();
    if (codes) codes.close();
    api = null;
    // Cerrar sesión borra el token guardado; quedan el servidor y el usuario.
    SonarisLoginStorage.clear();
    if (sessionCredentials) SonarisLoginStorage.save(sessionCredentials);
    connectForm.reset();
    connectForm.hidden = false;
    socialProfileSetup.hidden = true;
    socialProfileError.textContent = '';
    socialProfileForm.reset();
    passwordInput.type = 'password';
    passwordToggle.setAttribute('aria-pressed', 'false');
    passwordToggle.setAttribute('aria-label', 'Mostrar contraseña');
    passwordToggle.querySelector('.connect-password-eye').src = 'assets/icons/eye.svg?v=3';
    if (sessionCredentials) applyLoginCredentials(sessionCredentials);
    libraryView.hidden = true;
    connectView.hidden = false;
    appShell.classList.add('is-connect-screen');
    appShell.removeAttribute('data-section');
    document.documentElement.removeAttribute('data-section');
    setStatus('Sin conexión');
    startWelcomeGallery(localWelcomeGalleryItems);
  });

  loadLocalWelcomeGallery().then(function (galleryItems) {
    localWelcomeGalleryItems = galleryItems;
    if (!api && !connectView.hidden) startWelcomeGallery(localWelcomeGalleryItems);
  });
  if (rememberedLogin.error) {
    logLoginStorageError(rememberedLogin.error);
    connectError.textContent = 'No se pudo restaurar la sesión guardada en este dispositivo.';
  }
  if (rememberedLogin.credentials) {
    applyLoginCredentials(rememberedLogin.credentials);
    setRememberSessionEnabled(true);
    if (SonarisLoginStorage.readSession(rememberedLogin.credentials)) {
      isRestoringSession = true;
      connectForm.requestSubmit();
      // Si el formulario no llegó a enviarse, no hay nada que esperar.
      if (!api) finishRestoring();
    } else {
      finishRestoring();
      connectError.textContent = 'Introduce la contraseña para conectar.';
    }
  } else {
    finishRestoring();
  }

  document.addEventListener('focusin', function (event) {
    if (!event.target.closest('.overlay-panel')) lastNonOverlayFocus = event.target;
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      var overlays = ['playlist-delete-confirm', 'playlist-editor', 'playlist-picker', 'queue-panel', 'full-player'];
      for (var index = 0; index < overlays.length; index++) {
        var overlay = document.getElementById(overlays[index]);
        if (!overlay.hidden) {
          overlay.hidden = true;
          if (overlays[index] === 'playlist-picker') closePlaylistPicker();
          if (overlays[index] === 'playlist-editor') closePlaylistEditor();
          if (overlays[index] === 'playlist-delete-confirm') pendingDeletePlaylist = null;
          if (lastNonOverlayFocus && document.documentElement.contains(lastNonOverlayFocus) &&
              lastNonOverlayFocus.getClientRects().length) {
            lastNonOverlayFocus.focus();
          }
          return;
        }
      }
      if (!libraryView.hidden && !backButton.hidden) backButton.click();
    }
  });
})();
