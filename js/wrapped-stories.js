// Las historias del Wrapped (ES5).
// Con «reducir movimiento» no hay animaciones: cada revelación es un botón.
(function (root) {
  'use strict';

  var VOLUME = 30;
  // Dónde empieza cada canción: así nunca suena el silencio de la entrada.
  var SONG_START = 0.25;
  var HOLD_MS = 250;
  var PLAYLIST = 'Sonaris Wrapped ';
  var CHEST_STATES = {
    fiel: { name: 'Alma Fiel', icon: 'heart', motto: 'Los tuyos, siempre.', colors: ['#ff6b8f', '#a4245c'] },
    superfan: { name: 'Fan Número Uno', icon: 'mic', motto: 'Te sabes hasta los coros.', colors: ['#ff8a65', '#9c1f3f'] },
    bucle: { name: 'En Bucle', icon: 'loop', motto: 'Una vez más.', colors: ['#b98bff', '#4b2bb0'] },
    albumero: { name: 'Purista del Álbum', icon: 'disc', motto: 'De la primera a la última.', colors: ['#d9a066', '#6a3b1c'] },
    explorador: { name: 'Explorador Sonoro', icon: 'compass', motto: 'Siempre más allá.', colors: ['#4fe0b8', '#0f6a72'] },
    estrenos: { name: 'Cazaestrenos', icon: 'burst', motto: 'Tú lo escuchaste primero.', colors: ['#ff5fc4', '#5b1a8f'] },
    nostalgico: { name: 'Alma Nostálgica', icon: 'cassette', motto: 'Lo bueno no caduca.', colors: ['#f2c14e', '#8a4b12'] },
    eclectico: { name: 'Camaleón', icon: 'prism', motto: 'De todo, y bien.', colors: ['#8ce05a', '#1d7a52'] },
    coleccionista: { name: 'Coleccionista', icon: 'records', motto: 'Casi ni una repetida.', colors: ['#6fb6ff', '#2346a8'] },
    incansable: { name: 'Incansable', icon: 'bolt', motto: 'Sin botón de pausa.', colors: ['#ffb347', '#b8461a'] },
    noctambulo: { name: 'Noctámbulo', icon: 'moon', motto: 'La noche suena mejor.', colors: ['#8f9bff', '#1c1f6b'] },
    madrugador: { name: 'Madrugador', icon: 'sunrise', motto: 'Café y canciones.', colors: ['#ffc371', '#d6486b'] },
    finde: { name: 'Alma de Finde', icon: 'star', motto: 'El viernes empieza todo.', colors: ['#ff4f9a', '#6d1fd0'] },
    equilibrio: { name: 'Equilibrista', icon: 'balance', motto: 'En su justa medida.', colors: ['#5fd0e8', '#3a4fb0'] },
    estreno: { name: 'Recién Llegado', icon: 'sprout', motto: 'Esto acaba de empezar.', colors: ['#c4ee62', '#3c8a3a'] }
  };
  // Dibujos propios sobre una rejilla de 100×100.
  // Emblemas a color, uno por estado, sobre una rejilla de 100×100. Llevan sus propios
  // colores y degradados para verse igual en la tarjeta y en la imagen para compartir.
  var INK = 'stroke="#2a1033" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"';

  function shade(id, from, to) {
    return '<linearGradient id="wxe-' + id + '" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="' + from +
      '"/><stop offset="1" stop-color="' + to + '"/></linearGradient>';
  }
  function use(id) { return 'url(#wxe-' + id + ')'; }
  function shape(d, fill, extra) { return '<path d="' + d + '" fill="' + fill + '" ' + (extra || INK) + '/>'; }
  function line(d, color, width, extra) {
    return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + width +
      '" stroke-linecap="round" stroke-linejoin="round" ' + (extra || '') + '/>';
  }
  function disk(x, y, r, fill, extra) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '" ' + (extra || INK) + '/>';
  }
  function block(x, y, w, h, r, fill, extra) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" fill="' + fill + '" ' +
      (extra || INK) + '/>';
  }
  function twinkle(x, y, s, color) {
    return shape('M' + x + ' ' + (y - s) + 'q' + s * 0.18 + ' ' + s * 0.82 + ' ' + s + ' ' + s + 'q-' + s * 0.82 + ' ' +
      s * 0.18 + ' -' + s + ' ' + s + 'q-' + s * 0.18 + ' -' + s * 0.82 + ' -' + s + ' -' + s + 'q' + s * 0.82 + ' -' +
      s * 0.18 + ' ' + s + ' -' + s + 'Z', color || '#fff', 'stroke="none"');
  }
  function melody(x, y, color) {
    return line('M' + (x + 4) + ' ' + y + 'v-13l8-3', '#2a1033', 4.6) + line('M' + (x + 4) + ' ' + y + 'v-13l8-3', color, 2.4) +
      disk(x + 1, y + 1, 4, color, 'stroke="#2a1033" stroke-width="1.4"');
  }
  function art(gradients, body) { return '<defs>' + gradients + '</defs>' + body; }

  function headphones(top, spread, cup) {
    var left = 50 - spread;
    var right = 50 + spread;
    var band = 'M' + left + ' ' + (top + 30) + 'C' + left + ' ' + (top - 10) + ' ' + right + ' ' + (top - 10) + ' ' + right +
      ' ' + (top + 30);
    return line(band, '#2a1033', 8.6) + line(band, '#d9d4ea', 4.4) +
      block(left - 8, top + 22, 14, 24, 7, cup) + block(right - 6, top + 22, 14, 24, 7, cup) +
      line('M' + (left - 4) + ' ' + (top + 28) + 'v11M' + (right + 4) + ' ' + (top + 28) + 'v11', '#fff', 2, 'opacity=".6"');
  }

  var ICONS = {
    // Corazón con auriculares y su latido.
    heart: art(shade('heart', '#ff9aae', '#d11f55') + shade('cup', '#7a6bd8', '#2f2178'),
      shape('M50 90C20 70 10 54 12 40c2-14 14-20 24-18 7 1 12 6 14 11 2-5 7-10 14-11 10-2 22 4 24 18 2 14-8 30-38 50z',
        use('heart')) +
      line('M22 38c1-6 6-9 12-9', '#fff', 3.4, 'opacity=".75"') +
      line('M20 54h14l6-13 9 25 8-18 5 6h18', '#fff', 4) +
      headphones(14, 36, use('cup'))),

    // Micrófono de escenario rodeado de destellos, con su medalla de número uno.
    mic: art(shade('steel', '#ffffff', '#8c93ad') + shade('gold', '#ffe9a3', '#c58a14') + shade('grip', '#5b4a86', '#221640'),
      shape('M30 66L20 94l12-6 8 10 8-28z', '#e8426a') + shape('M70 66l10 28-12-6-8 10-8-28z', '#c02a55') +
      shape('M42 52h16l-4 32h-8z', use('grip')) +
      block(37, 48, 26, 8, 4, use('gold')) +
      block(31, 6, 38, 46, 19, use('steel')) +
      line('M36 16h28M32 26h36M32 36h36M36 45h28M42 9v41M50 7v44M58 9v41', '#59607c', 1.4, 'opacity=".8"') +
      block(30, 26, 40, 7, 3, use('gold')) +
      line('M39 15c2-3 5-5 9-5', '#fff', 3, 'opacity=".9"') +
      disk(50, 74, 13, use('gold')) + line('M46 70l5-4v16', '#7a3d00', 4) +
      twinkle(15, 24, 8, '#ffe9a3') + twinkle(85, 18, 6) + twinkle(86, 50, 7, '#ffe9a3') + twinkle(13, 52, 5)),

    // Cinta sin fin que vuelve sobre sí misma.
    loop: art('<linearGradient id="wxe-loop" gradientUnits="userSpaceOnUse" x1="8" y1="40" x2="92" y2="76">' +
        '<stop offset="0" stop-color="#6ef0ff"/><stop offset=".5" stop-color="#b98bff"/>' +
        '<stop offset="1" stop-color="#ff6fae"/></linearGradient>',
      line('M50 60C38 44 30 40 22 42 6 46 8 76 24 78c10 1 18-8 26-18s16-20 26-18c16 3 18 32 2 36-9 2-17-4-28-18',
        '#2a1033', 15) +
      line('M50 60C38 44 30 40 22 42 6 46 8 76 24 78c10 1 18-8 26-18s16-20 26-18c16 3 18 32 2 36-9 2-17-4-28-18',
        use('loop'), 10) +
      line('M18 49c-4 3-5 9-3 14', '#fff', 2.6, 'opacity=".75"') +
      shape('M63 34l18 6-13 13z', '#ff6fae') + shape('M37 86l-18-6 13-13z', '#6ef0ff') +
      melody(38, 30, '#ffe066') + melody(56, 24, '#fff') +
      twinkle(14, 26, 6) + twinkle(86, 90, 6, '#ffe9a3')),

    // Un disco asomando de su funda.
    disc: art(shade('vinyl', '#4a3f63', '#120c20') + shade('sleeve', '#ffb56b', '#c0346a') + shade('label', '#fff0a8', '#f08a24'),
      disk(62, 50, 34, use('vinyl')) +
      disk(62, 50, 27, 'none', 'stroke="#7d71a0" stroke-width="1" opacity=".8"') +
      disk(62, 50, 21, 'none', 'stroke="#7d71a0" stroke-width="1" opacity=".8"') +
      disk(62, 50, 13, use('label')) + disk(62, 50, 3, '#2a1033', 'stroke="none"') +
      line('M80 28c7 6 10 14 10 22', '#fff', 3, 'opacity=".55"') +
      block(8, 20, 52, 60, 5, use('sleeve')) +
      disk(34, 44, 13, '#fff1b8', 'stroke="none"') +
      shape('M10 66q14-14 24-4t24-6v20q0 2-3 2H13q-3 0-3-3z', '#5b2a7a', 'stroke="none"') +
      shape('M10 74q16-8 26 0t22-2v4q0 2-3 2H13q-3 0-3-3z', '#2f1750', 'stroke="none"') +
      line('M13 25h20', '#fff', 3, 'opacity=".7"') + block(8, 20, 52, 60, 5, 'none') +
      twinkle(78, 14, 7, '#ffe9a3') + twinkle(88, 84, 6)),

    // Brújula de latón.
    compass: art(shade('brass', '#fff0b0', '#a8700f') + shade('face', '#fffdf2', '#e6d3ac'),
      disk(50, 11, 7, 'none', 'stroke="#2a1033" stroke-width="7"') +
      disk(50, 11, 7, 'none', 'stroke="#f0bd45" stroke-width="3"') +
      disk(50, 55, 40, use('brass')) + disk(50, 55, 31, use('face')) +
      line('M50 27v6M50 77v6M22 55h6M72 55h6M30 35l4 4M70 35l-4 4M30 75l4-4M70 75l-4-4', '#7a5010', 2.4) +
      shape('M50 55l-9-4 25-17-9 25z', '#ec3a55') + shape('M50 55l9 4-25 17 9-25z', '#3d6fe0') +
      disk(50, 55, 5, use('brass')) +
      line('M25 33c6-9 15-14 25-14', '#fff', 3, 'opacity=".8"') +
      twinkle(87, 18, 8) + twinkle(13, 88, 6, '#ffe9a3')),

    // Un cohete: lo nuevo, antes que nadie.
    burst: art(shade('hull', '#ffffff', '#b9c2e0') + shade('fin', '#ff7a8a', '#c4184c') + shade('fire', '#fff3a0', '#ff6a1f') +
        shade('glass', '#bdf4ff', '#2b7fd0'),
      '<g transform="rotate(40 50 50)">' +
      shape('M40 68c-2 14 4 20 10 30 6-10 12-16 10-30z', use('fire')) +
      shape('M45 70c0 8 2 11 5 16 3-5 5-8 5-16z', '#fff8c4', 'stroke="none"') +
      shape('M36 46C22 54 20 66 22 76l16-10z', use('fin')) + shape('M64 46c14 8 16 20 14 30l-16-10z', use('fin')) +
      shape('M50 4C66 16 68 40 62 70H38C32 40 34 16 50 4z', use('hull')) +
      shape('M50 4c8 6 12 13 14 21H36C38 17 42 10 50 4z', use('fin')) +
      disk(50, 40, 9, '#d9a43a') + disk(50, 40, 6, use('glass')) +
      line('M42 30c-2 10-2 20 0 30', '#fff', 3, 'opacity=".9"') + block(41, 66, 18, 7, 3, '#8a93b8') + '</g>' +
      twinkle(18, 20, 9, '#ffe9a3') + twinkle(86, 78, 8) + twinkle(30, 40, 4) + melody(10, 66, '#ffe066')),

    // Una cinta de casete.
    cassette: art(shade('shell', '#ffcf6b', '#d4572a') + shade('paper', '#fffaf0', '#f0ddb8'),
      block(7, 20, 86, 62, 7, use('shell')) + block(15, 26, 70, 40, 4, use('paper')) +
      block(15, 53, 70, 6, 0, '#e8426a', 'stroke="none"') + block(15, 59, 70, 4, 0, '#2fb8b0', 'stroke="none"') +
      line('M22 33h40', '#7a4a1c', 2.4) +
      block(25, 38, 50, 17, 8.5, '#3a2148') +
      disk(35, 46.5, 6.5, '#fff') + disk(65, 46.5, 6.5, '#fff') +
      line('M35 42v9M31 44l8 5M39 44l-8 5M65 42v9M61 44l8 5M69 44l-8 5', '#3a2148', 1.6) +
      block(43, 43, 14, 7, 1, '#8a5a3a', 'stroke="none"') +
      shape('M28 82l6-12h32l6 12z', '#a83c1c') +
      disk(39, 76, 2.2, '#2a1033', 'stroke="none"') + disk(61, 76, 2.2, '#2a1033', 'stroke="none"') +
      disk(12, 25, 2, '#fff2c0', 'stroke="none"') + disk(88, 25, 2, '#fff2c0', 'stroke="none"') +
      disk(12, 77, 2, '#fff2c0', 'stroke="none"') + disk(88, 77, 2, '#fff2c0', 'stroke="none"') +
      twinkle(84, 10, 7, '#ffe9a3') + melody(12, 15, '#fff')),

    // Un camaleón de colores subido a su rama.
    prism: art('<linearGradient id="wxe-skin" gradientUnits="userSpaceOnUse" x1="16" y1="78" x2="92" y2="26">' +
        '<stop offset="0" stop-color="#8f6bff"/><stop offset=".28" stop-color="#2fd3c4"/>' +
        '<stop offset=".55" stop-color="#5fe05a"/><stop offset=".82" stop-color="#ffe04a"/>' +
        '<stop offset="1" stop-color="#ff9a3d"/></linearGradient>',
      line('M30 60C14 50 3 62 8 73c6 11 23 10 24-2 1-9-11-11-14-4-2 4 2 7 6 5', '#2a1033', 11) +
      line('M30 60C14 50 3 62 8 73c6 11 23 10 24-2 1-9-11-11-14-4-2 4 2 7 6 5', use('skin'), 7) +
      shape('M24 68C20 48 34 33 52 33c5 0 9 1 12-3 5-9 13-15 19-13 1 6 0 9-1 12 8 3 13 11 13 18 0 6-8 8-17 8-5 0-7 3-8 7' +
        '-3 11-16 13-28 13-10 0-16-1-18-7z', use('skin')) +
      line('M38 39c-3 9-2 20 2 30M51 36c-2 9-1 22 3 36M62 42c0 8 1 14 4 18', '#fff', 3.4, 'opacity=".45"') +
      shape('M28 43l-2-12 11 6zM37 37l3-12 7 11zM49 34l7-10 3 11z', '#ffe04a') +
      disk(76, 38, 11, '#b6f25a') + disk(76, 38, 6.5, '#fff') + disk(78, 38, 3.4, '#2a1033', 'stroke="none"') +
      disk(79.4, 36.4, 1.3, '#fff', 'stroke="none"') +
      line('M95 50c-6 2-13 3-20 1', '#2a1033', 2.2) +
      line('M5 84c24-5 56 4 90-4', '#2a1033', 9) + line('M5 84c24-5 56 4 90-4', '#9a5a2c', 5.4) +
      line('M42 71l-4 10M38 81l-5 2M38 81l4 3M62 68l4 12M66 80l-4 3M66 80l6 1', '#2a1033', 6.4) +
      line('M42 71l-4 10M38 81l-5 2M38 81l4 3M62 68l4 12M66 80l-4 3M66 80l6 1', '#5fe05a', 3) +
      shape('M84 82c2-9 9-12 14-11-1 8-6 12-14 11z', '#6ee05a') + shape('M14 85c-3 8-9 10-13 8 2-7 6-10 13-8z', '#4cc84c')),

    // Una caja llena de vinilos.
    records: art(shade('crate', '#e6a45c', '#8a4a1c') + shade('wax', '#52466e', '#150e24'),
      disk(32, 36, 22, use('wax')) + disk(32, 36, 8, '#ff6fae') + disk(32, 36, 1.8, '#2a1033', 'stroke="none"') +
      disk(68, 34, 22, use('wax')) + disk(68, 34, 8, '#5fd0e8') + disk(68, 34, 1.8, '#2a1033', 'stroke="none"') +
      disk(50, 30, 23, use('wax')) + disk(50, 30, 15, 'none', 'stroke="#7d71a0" stroke-width="1"') +
      disk(50, 30, 9, '#ffd447') + disk(50, 30, 2, '#2a1033', 'stroke="none"') +
      block(12, 46, 30, 22, 2, '#7b5cff') + block(40, 42, 24, 26, 2, '#2fd3a0') + block(60, 47, 28, 21, 2, '#ff8a4a') +
      shape('M8 54h84l-6 36H14z', use('crate')) +
      line('M12 66h76M14 78h72', '#5a2d0c', 2.4) + block(37, 57, 26, 8, 4, '#5a2d0c') +
      line('M12 58h20', '#ffe0b0', 2.4, 'opacity=".8"') +
      twinkle(88, 14, 7, '#ffe9a3') + twinkle(10, 18, 6)),

    // Un rayo entre unos auriculares: no para nunca.
    bolt: art(shade('flash', '#fff6a0', '#ff8a1f') + shade('pad', '#ff7a8a', '#a8185a'),
      line('M6 40h12M3 52h14M8 64h10M82 40h12M83 52h14M82 64h10', '#fff', 3, 'opacity=".8"') +
      headphones(16, 33, use('pad')) +
      shape('M57 6L27 55h18l-8 39 37-52H54l13-36z', use('flash')) +
      line('M53 14L35 49', '#fff', 3.4, 'opacity=".85"') +
      twinkle(84, 16, 8) + twinkle(15, 18, 6, '#ffe9a3')),

    // Un búho con auriculares sobre la luna.
    moon: art(shade('crescent', '#fff8c8', '#f2b52c') + shade('feather', '#9aa2ff', '#3b2f8f') + shade('muff', '#ff7ab8', '#a8206a'),
      shape('M14 54C6 84 38 100 66 92c10-3 18-9 22-17-26 10-60 6-74-21z', use('crescent')) +
      shape('M28 30l-3-18 16 9q9-4 18 0l16-9-3 18c8 9 10 22 8 32-3 14-15 21-30 21s-27-7-30-21c-2-10 0-23 8-32z',
        use('feather')) +
      shape('M37 58q13 9 26 0 4 22-13 23-17-1-13-23z', '#d8d6ff', 'stroke="none"') +
      line('M42 66l4 3 4-3 4 3 4-3M46 74l4 3 4-3', '#6a5ed0', 2) +
      disk(39, 42, 11.5, '#fff') + disk(61, 42, 11.5, '#fff') +
      disk(40, 43, 6.5, '#ffa21f', 'stroke="none"') + disk(60, 43, 6.5, '#ffa21f', 'stroke="none"') +
      disk(40, 43, 3.4, '#2a1033', 'stroke="none"') + disk(60, 43, 3.4, '#2a1033', 'stroke="none"') +
      disk(41.6, 41, 1.4, '#fff', 'stroke="none"') + disk(61.6, 41, 1.4, '#fff', 'stroke="none"') +
      shape('M45 50h10l-5 10z', '#ffc23a') +
      line('M24 40C24 6 76 6 76 40', '#2a1033', 7.4) + line('M24 40C24 6 76 6 76 40', '#d9d4ea', 3.4) +
      block(17, 36, 11, 21, 5.5, use('muff')) + block(72, 36, 11, 21, 5.5, use('muff')) +
      line('M40 83v6M48 84v6M56 84v6M62 82v6', '#ffc23a', 3) +
      twinkle(11, 20, 7) + twinkle(90, 22, 5, '#ffe9a3') + twinkle(91, 58, 4)),

    // El primer café con el sol asomando.
    sunrise: art(shade('sun', '#fff6b0', '#ff9a2a') + shade('mug', '#ffffff', '#c9d2ee') + shade('stripe', '#ff7a8a', '#c4184c'),
      line('M50 6v9M20 16l7 8M80 16l-7 8M8 40l10 3M92 40l-10 3', '#fff2a8', 4.4) +
      disk(50, 48, 28, use('sun')) +
      line('M42 42c-7-8 7-10 0-19M55 42c-7-8 7-10 0-19', '#fff', 3.6, 'opacity=".95"') +
      line('M70 56c18-2 18 24-4 23', '#2a1033', 10) + line('M70 56c18-2 18 24-4 23', '#dfe5f8', 5.4) +
      shape('M24 48h48v20c0 13-9 21-24 21s-24-8-24-21z', use('mug')) +
      shape('M24 58h48v10H24z', use('stripe'), 'stroke="none"') +
      '<ellipse cx="48" cy="49" rx="23" ry="5" fill="#7a431c" ' + INK + '/>' +
      '<ellipse cx="48" cy="91" rx="36" ry="5" fill="#e6ebfb" ' + INK + '/>' +
      line('M30 72c1 6 4 9 8 11', '#fff', 3, 'opacity=".9"') + melody(60, 22, '#ffe066') + twinkle(14, 66, 6)),

    // Bola de discoteca.
    star: art(shade('mirror', '#ffffff', '#6f78b8'),
      line('M50 2v18', '#2a1033', 3.4) + block(43, 14, 14, 9, 3, '#d9a43a') +
      disk(50, 55, 33, use('mirror')) +
      shape('M30 40l10-4 3 11-11 3zM56 25l11 5-4 10-10-3zM63 58l13-1-3 12-12 2z', '#ff6fae', 'stroke="none"') +
      shape('M43 47l13-1 1 12-13 1zM28 64l11 1 4 11-8-3z', '#5fd0e8', 'stroke="none"') +
      shape('M57 72l11-2-8 11-7 1zM18 51l10-1v12l-9-1z', '#ffd447', 'stroke="none"') +
      line('M18 44q32 10 64 0M17 58q33 12 66 0M23 73q27 10 54 0M50 22v66M50 22C32 36 30 74 50 88M50 22c18 14 20 52 0 66',
        '#3d3a70', 1.3, 'opacity=".75"') +
      disk(50, 55, 33, 'none') + line('M29 38c4-6 10-10 16-11', '#fff', 3.6) +
      twinkle(14, 24, 10) + twinkle(86, 30, 8, '#ffe9a3') + twinkle(88, 82, 6) + melody(4, 86, '#ff8ac8')),

    // Balanza con un corazón y una nota en cada plato.
    balance: art(shade('gold2', '#fff0b0', '#b57a10') + shade('love', '#ff9aae', '#d11f55'),
      shape('M46 20h8v66h-8z', use('gold2')) + block(30, 84, 40, 9, 4, use('gold2')) +
      line('M16 29c22-9 46-9 68 0', '#2a1033', 8) + line('M16 29c22-9 46-9 68 0', '#f4c445', 4) +
      disk(50, 18, 8, use('gold2')) +
      line('M18 30L6 60M18 30l12 30M82 30L70 60M82 30l12 30', '#fff2c0', 1.8) +
      shape('M18 54c-9-6-11-10-10-14 1-5 8-6 10-1 2-5 9-4 10 1 1 4-1 8-10 14z', use('love')) +
      melody(77, 54, '#6ef0ff') +
      shape('M3 60h30q-3 14-15 14T3 60z', use('gold2')) + shape('M67 60h30q-3 14-15 14T67 60z', use('gold2')) +
      twinkle(78, 11, 6) + twinkle(22, 12, 5, '#ffe9a3')),

    // Un brote que nace de un disco.
    sprout: art(shade('leaf', '#c9ff6a', '#2f9a3c') + shade('soil', '#4a3f63', '#150e24'),
      '<ellipse cx="50" cy="80" rx="40" ry="13" fill="' + use('soil') + '" ' + INK + '/>' +
      '<ellipse cx="50" cy="78" rx="26" ry="7.5" fill="none" stroke="#7d71a0" stroke-width="1.2"/>' +
      '<ellipse cx="50" cy="77" rx="12" ry="4" fill="#ffd447" ' + INK + '/>' +
      line('M50 76C48 62 52 52 50 38', '#2a1033', 8) + line('M50 76C48 62 52 52 50 38', '#4cc84c', 4) +
      shape('M49 52C30 60 12 48 12 28c22-5 38 6 37 24z', use('leaf')) +
      shape('M51 42C49 22 66 8 88 12c1 22-17 34-37 30z', use('leaf')) +
      line('M45 49C36 45 28 40 20 34M56 38c8-7 16-13 24-19', '#e9ffc0', 2.4) +
      melody(70, 60, '#fff') + twinkle(20, 66, 6, '#ffe9a3') + twinkle(36, 14, 7))
  };

  // El paisaje de la tarjeta de cada estado, en una ventana de 200×120.
  function sceneArt(key) {
    var out = '';
    var i;
    var shape = function (tag, attrs) { out += '<' + tag + ' ' + attrs + '/>'; };
    var dot = function (x, y, r, fill, alpha) {
      shape('circle', 'cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '" opacity="' + alpha + '"');
    };
    var path = function (d, fill, alpha) { shape('path', 'd="' + d + '" fill="' + fill + '" opacity="' + alpha + '"'); };
    var hills = function () {
      path('M0 96Q45 70 90 94T200 86V120H0Z', '#000', 0.28);
      path('M0 108Q60 88 120 106T200 102V120H0Z', '#000', 0.45);
    };
    var stars = function (count) {
      for (i = 0; i < count; i += 1) dot((i * 47 + 11) % 200, (i * 29 + 7) % 78, 0.6 + (i % 3) * 0.5, '#fff', 0.85);
    };
    if (key === 'noctambulo') {
      stars(34);
      dot(150, 34, 20, '#fff6cf', 1);
      dot(159, 29, 17, '#1c1f6b', 0.92);
      hills();
    } else if (key === 'madrugador' || key === 'estreno') {
      for (i = 0; i < 9; i += 1) path('M100 92L' + (i * 28 - 20) + ' 0h14Z', '#fff', 0.12);
      dot(100, 92, 30, '#fff1b8', 1);
      hills();
    } else if (key === 'explorador') {
      stars(12);
      path('M0 100L48 42l30 36 28-52 46 62 20-24 28 36v20H0Z', '#000', 0.34);
      path('M106 26l11 16-8-3-5 6-6-3Z', '#fff', 0.9);
      hills();
    } else if (key === 'bucle' || key === 'albumero') {
      for (i = 11; i > 0; i -= 1) dot(100, 60, i * 11, i % 2 ? '#fff' : '#000', i % 2 ? 0.1 : 0.2);
    } else if (key === 'coleccionista' || key === 'nostalgico') {
      for (i = 0; i < 40; i += 1) {
        var tall = 40 - (i < 20 ? i % 4 : i % 3) * 3;
        shape('rect', 'x="' + (i % 20 * 10 + 1) + '" y="' + ((i < 20 ? 54 : 108) - tall) + '" width="8" height="' +
          tall + '" rx="1" fill="' + ['#fff', '#000', '#ffd666'][i % 3] + '" opacity=".26"');
      }
      path('M0 54h200v6H0ZM0 108h200v6H0Z', '#000', 0.4);
    } else if (key === 'incansable') {
      for (i = 0; i < 12; i += 1) {
        var long = 30 + i * 11 % 50;
        path('M' + (i * 37 % 200) + ' ' + (i * 10 + 4) + 'h' + long + 'v2h-' + long + 'Z', '#fff', 0.35);
      }
      path('M70 0L52 66h22L60 120l56-74H92L108 0Z', '#fff', 0.16);
    } else if (key === 'superfan' || key === 'finde') {
      path('M30 0L-6 120h72Z', '#fff', 0.16);
      path('M170 0l36 120h-72Z', '#fff', 0.16);
      path('M100 0L64 120h72Z', '#fff', 0.1);
      for (i = 0; i < 30; i += 1) {
        dot((i * 53 + 17) % 200, (i * 31 + 5) % 96, 1 + i % 3, ['#ffd666', '#fff', '#6ef0ff'][i % 3], 0.8);
      }
      for (i = 0; i < 18; i += 1) dot(i * 12, 118 - i % 3 * 3, 9, '#000', 0.5);
    } else if (key === 'estrenos') {
      var edge = function (angle) {
        return (100 + Math.round(Math.cos(angle) * 190)) + ' ' + (60 + Math.round(Math.sin(angle) * 190));
      };
      for (i = 0; i < 18; i += 1) path('M100 60L' + edge(i * 0.349) + 'L' + edge(i * 0.349 + 0.16) + 'Z', '#fff', 0.14);
    } else if (key === 'eclectico') {
      ['#ff5c7a', '#ffb347', '#ffe66d', '#6ee7a0', '#5fd0e8', '#8f7bff'].forEach(function (color, band) {
        var y = band * 17;
        path('M0 ' + (20 + y) + 'Q50 ' + (y - 8) + ' 100 ' + (20 + y) + 'T200 ' + (20 + y) + 'v14Q150 ' + (y + 54) +
          ' 100 ' + (34 + y) + 'T0 ' + (34 + y) + 'Z', color, 0.5);
      });
    } else {
      // Fiel y equilibrista: destellos y ondas.
      stars(18);
      for (i = 0; i < 5; i += 1) {
        path('M0 ' + (62 + i * 12) + 'Q50 ' + (40 + i * 12) + ' 100 ' + (62 + i * 12) + 'T200 ' + (62 + i * 12) +
          'V120H0Z', '#000', 0.12);
      }
    }
    return '<svg viewBox="0 0 200 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + out + '</svg>';
  }

  function number(value) {
    return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function plural(count, one, many) { return count === 1 ? one : many; }

  function plays(count) { return number(count) + plural(count, ' escucha', ' escuchas'); }

  function fit(text, letters) {
    var longest = String(text).split(/\s+/).reduce(function (most, word) { return Math.max(most, word.length); }, 1);
    return Math.max(0.55, Math.min(1, letters / longest)).toFixed(2);
  }

  function nameOf(kind, item) { return kind === 'tracks' ? item.title : item.name; }

  function withName(items) {
    return (items || []).filter(function (item) { return item.name; });
  }

  // Solo hay historias para lo que el servidor ha podido calcular.
  function buildSlides(data) {
    if (!data.listen_count) return [{ type: 'empty' }];
    var songs = data.top_tracks || [];
    var albums = withName(data.top_albums);
    var artists = (data.top_artists || []).slice(0, 5);
    var slides = [{ type: 'intro' }];
    if (data.first_listen) slides.push({ type: 'first', song: data.first_listen });
    slides.push({ type: 'minutes', seconds: data.listened_seconds });
    if (data.music_age) slides.push({ type: 'age', age: data.music_age });
    if (data.genres && data.genres.count) slides.push({ type: 'genres', genres: data.genres });
    if (data.status && CHEST_STATES[data.status.key]) slides.push({ type: 'status', status: data.status });
    if (data.unique) slides.push({ type: 'songs', tracks: data.unique.tracks, plays: data.listen_count });
    for (var place = Math.min(3, songs.length); place >= 1; place -= 1) {
      slides.push({ type: ['winner', 'second', 'third'][place - 1], place: place, song: songs[place - 1] });
    }
    if (songs.length) {
      slides.push({ type: 'topsongs', items: songs.slice(0, 20) });
      slides.push({ type: 'playlist', items: songs.slice(0, 20) });
    }
    if (albums.length) {
      slides.push({ type: 'crate', items: albums.slice(0, 3) });
      slides.push({ type: 'topalbums', items: albums.slice(0, 20) });
    }
    if (artists.length) slides.push({ type: 'artists', items: artists });
    slides.push({ type: 'farewell' }, { type: 'summary' });
    return slides;
  }

  // Una canción por historia; las del podio se reservan para su revelación.
  // `null` = se busca al llegar (el álbum o artista que esté en pantalla).
  function soundtrack(slides, data, extra) {
    var top = (data.top_tracks || []).map(function (track) { return track.track_id; });
    var used = {};
    var queue = top.slice(3).concat(extra || []).filter(function (id) {
      if (!id || used[id] || top.slice(0, 3).indexOf(id) >= 0) return false;
      used[id] = true;
      return true;
    });
    var spare = queue.length ? queue : top;
    var position = 0;
    return slides.map(function (slide) {
      if (slide.song) return slide.song.track_id;
      if (slide.type === 'crate' || slide.type === 'topalbums' || slide.type === 'artists') return null;
      if ((slide.type === 'summary' || slide.type === 'farewell') && top.length) return top[0];
      if (!spare.length) return '';
      position += 1;
      return spare[(position - 1) % spare.length];
    });
  }

  // Frase de cada estado con las cifras que lo justifican.
  function reason(status) {
    var m = status.metrics;
    var percent = function (value) { return Math.round((value || 0) * 100) + ' %'; };
    return {
      fiel: 'El ' + percent(m.top_artists_share) + ' de tus escuchas fue para tus cinco artistas favoritos.',
      superfan: 'El ' + percent(m.top_artist_share) + ' de todo lo que sonó fue de un mismo artista.',
      bucle: 'El ' + percent(m.repeat_share) + ' de las veces volviste a una canción que ya había sonado.',
      albumero: 'El ' + percent(m.album_share) + ' de las veces seguiste con otra canción del mismo disco.',
      explorador: 'El ' + percent(m.new_artists_share) + ' de tus artistas eran nuevos para ti este año.',
      estrenos: 'El ' + percent(m.fresh_share) + ' de lo que escuchaste acababa de salir.',
      nostalgico: 'El ' + percent(m.old_share) + ' de tus escuchas tiene quince años o más.',
      eclectico: number(m.genres || 0) + ' géneros distintos y ninguno manda: te va todo.',
      coleccionista: number(m.tracks || 0) + ' canciones distintas. Casi nunca te quedas en la misma.',
      incansable: 'Música el ' + percent(m.days_share) + ' de los días, ' + number(m.minutes_per_day || 0) +
        ' minutos en cada uno.',
      noctambulo: 'El ' + percent(m.night_share) + ' de tus escuchas fue entre medianoche y las seis.',
      madrugador: 'El ' + percent(m.morning_share) + ' de tus escuchas fue antes de las diez de la mañana.',
      finde: 'El ' + percent(m.weekend_share) + ' de tu música sonó en sábado o domingo.',
      equilibrio: 'Repites lo que te gusta sin dejar de moverte: ni un extremo ni otro.',
      estreno: 'Todavía hay pocas escuchas para encasillarte. El año que viene lo sabremos.'
    }[status.key];
  }

  function node(tag, className, text) {
    var element = document.createElement(tag);
    element.className = className || '';
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function add(parent, tag, className, text) {
    var element = node(tag, className, text);
    parent.appendChild(element);
    return element;
  }

  function icon(name) {
    var holder = node('span', 'wx-icon');
    holder.setAttribute('aria-hidden', 'true');
    holder.innerHTML = '<svg viewBox="0 0 100 100">' + ICONS[name] + '</svg>';
    return holder;
  }

  var creating = Object.create(null);

  // Comprueba solo los puestos necesarios, con seis lecturas simultáneas como máximo.
  function availableTracks(api, data, current, more) {
    var ids = [];
    var seen = Object.create(null);
    var omitted = 0;
    function resolve(track) {
      if (!track.track_id) return null;
      if (String(track.track_id).indexOf('externo:') === 0) {
        return api.search(track.title + ' ' + track.artist).then(function (found) {
          var match = found.song.filter(function (song) {
            return song.title === track.title && song.artist === track.artist &&
              (!track.album || song.album === track.album);
          })[0];
          return match && match.id;
        });
      }
      return api.getSong(track.track_id).then(function (song) {
        if (!song || !song.id) throw new Error('Respuesta incompleta de Navidrome');
        return song.id;
      }, function (error) {
        // Solo el código Subsonic 70 confirma que el recurso ya no existe.
        if (Number(error.subsonicCode) === 70) return null;
        throw error;
      });
    }
    function page(result, offset) {
      var tracks = result.playlist_tracks;
      if (!Array.isArray(tracks) || (result.playlist_more && !tracks.length)) {
        throw new Error('Ranking incompleto de Sonaris Listen');
      }
      var index = 0;
      function batch() {
        current();
        if (ids.length === 70 || index === tracks.length) {
          if (ids.length < 70 && result.playlist_more) {
            return more(offset + index).then(function (next) { return page(next, offset + index); });
          }
          return Promise.resolve({ ids: ids, omitted: omitted });
        }
        var group = tracks.slice(index, index + Math.min(6, 70 - ids.length));
        index += group.length;
        return Promise.all(group.map(resolve)).then(function (values) {
          values.forEach(function (id) {
            if (!id || seen[id]) omitted += 1;
            else {
              seen[id] = true;
              ids.push(id);
            }
          });
          return batch();
        });
      }
      return batch();
    }
    return page(data, 0);
  }

  function savePlaylist(options, confirmedId) {
    var api = options.playlistApi;
    var data = options.data;
    var name = PLAYLIST + data.year;
    var me = api.username.toLowerCase();
    var key = JSON.stringify([api.serverUrl, me, name]);
    function current() {
      if (!options.playlistCurrent()) throw new Error('Wrapped caducado');
    }
    if (creating[key]) return Promise.resolve({ busy: true });
    creating[key] = true;
    function clear() { delete creating[key]; }
    return Promise.resolve().then(function () {
      current();
      return api.getPlaylists();
    }).then(function (lists) {
      current();
      var mine = lists.filter(function (list) {
        return list.name === name && String(list.owner || me).toLowerCase() === me;
      })[0];
      if (mine && (!mine.owner || !mine.id)) return { unknownOwner: true };
      if (mine && !confirmedId) return { existing: mine.id };
      if (confirmedId && (!mine || mine.id !== confirmedId)) return { changed: true };
      return availableTracks(api, data, current, options.moreTracks).then(function (selection) {
        current();
        if (!selection.ids.length) return { count: 0, omitted: selection.omitted };
        return api.saveWrappedPlaylist(name, selection.ids, confirmedId).then(function () {
          return { count: selection.ids.length, omitted: selection.omitted };
        });
      });
    }).then(function (result) {
      clear();
      return result;
    }, function (error) {
      clear();
      throw error;
    });
  }

  // options: { data, userName, extraSongs(), albumSong(album), artistSong(artist, skip), coverUrl(kind, item),
  //   covers(), logoUrl, streamUrl(id), startUrl(id, fraction), createAudio(), pausePlayer(), sleepDeadline(), playlistApi, playlistCurrent(), moreTracks(offset), onClose() }
  function open(options) {
    var data = options.data;
    var logoUrl = options.logoUrl || 'assets/sonaris-logo.png';
    var spec = null;
    var slides = buildSlides(data);
    var still = Boolean(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var index = 0;
    var elapsed = 0;
    var duration = 0;
    var held = false;
    var muted = false;
    var closed = false;
    var panel = false;
    var timers = [];
    var pool = [];
    var urls = {};
    var opener = document.activeElement;
    var shell = document.getElementById('app-shell');
    // El temporizador de apagado también calla las historias. Se lee antes de pausar la cola.
    var stopAt = options.sleepDeadline ? options.sleepDeadline() : 0;
    function asleep() { return Boolean(stopAt) && Date.now() >= stopAt; }
    var resumePlayer = options.pausePlayer ? options.pausePlayer() : null;
    var audio = root.Audio && options.streamUrl && resumePlayer !== false ?
      (options.createAudio ? options.createAudio() : new root.Audio()) : null;
    var playing = '';
    var tracks = soundtrack(slides, data, []);

    var overlay = node('div', 'wx' + (still ? ' is-still' : ''));
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Sonaris Wrapped ' + data.year);
    var frame = add(overlay, 'div', 'wx-frame');
    var palette = root.SonarisWrappedTheme(data.year);
    Object.keys(palette).forEach(function (key) {
      overlay.style.setProperty('--edition-' + key, palette[key]);
    });
    var back = add(frame, 'div', 'wx-back');
    back.setAttribute('aria-hidden', 'true');
    ['wx-blob is-a', 'wx-blob is-b', 'wx-sonar'].forEach(function (name) { add(back, 'span', name); });
    var bars = add(frame, 'div', 'wx-bars');
    var segments = slides.map(function () { return add(bars, 'span', 'wx-bar'); });
    var fills = segments.map(function (segment) { return add(segment, 'span', 'wx-bar-fill'); });
    var top = add(frame, 'div', 'wx-top');
    var brand = add(top, 'span', 'wx-brand', 'SONARIS');
    var edition = add(brand, 'em', '');
    var stage = add(frame, 'div', 'wx-stage');

    function control(label, text, run) {
      var button = add(top, 'button', 'wx-control', text);
      button.type = 'button';
      button.title = label;
      button.setAttribute('aria-label', label);
      button.addEventListener('click', run);
      return button;
    }

    var shareButton = root.SonarisWrappedCard ? control('Compartir esta historia', '', shareStory) : null;
    if (shareButton) {
      shareButton.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
        '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ' +
        'd="M12 15V3.5M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8"/></svg>';
      shareButton.hidden = true;
    }
    var pauseButton = control('Pausar', '❚❚', function () { setHeld(!held); });
    var muteButton = audio ? control('Silenciar', '♪', toggleMute) : null;
    var closeButton = control('Cerrar', '✕', close);
    document.body.appendChild(overlay);
    if (shell) shell.setAttribute('inert', '');

    // Todo se mide en --u: la historia se ve igual en cualquier pantalla.
    function measure() {
      var width = frame.clientWidth;
      var height = frame.clientHeight;
      if (width && height) overlay.style.setProperty('--u', Math.min(width / 100, height / 172) + 'px');
      if (refit) refit();
    }
    measure();
    root.addEventListener('resize', measure);

    // La colección no se puede desplazar: si no cabe, se encoge entera.
    var refit = null;
    function shrinkToFit(page, last) {
      page.style.removeProperty('--u');
      var unit = parseFloat(overlay.style.getPropertyValue('--u'));
      for (var turn = 0; unit && turn < 4; turn += 1) {
        var room = page.clientHeight - 4;
        var used = last.offsetTop + last.offsetHeight;
        if (!room || !(used > room)) return;
        unit *= Math.max(.5, room / used - .02);
        page.style.setProperty('--u', unit + 'px');
      }
    }

    function later(run, ms) {
      var at = index;
      timers.push(root.setTimeout(function () {
        if (!closed && at === index) run();
      }, ms));
    }

    // Sin animaciones, lo que se haría con el tiempo ocurre al pulsar un botón.
    function sequence(page, label, steps, finish) {
      if (!still) {
        steps.forEach(function (step) { later(step[1], step[0]); });
        later(finish.run, finish.at);
        return;
      }
      var button = action(page, label, function () {
        button.remove();
        finish.run();
      }, 'is-main');
    }

    function play(id) {
      if (!audio || closed || asleep() || id === playing) return;
      playing = id;
      if (!id || String(id).indexOf('externo:') === 0) {
        audio.pause();
        return;
      }
      // Si la música llega convertida no se puede adelantar: la app pide al
      // servidor que empiece ya en ese punto (options.startUrl).
      var later = options.startUrl ? options.startUrl(id, SONG_START) : null;
      var point = 0;
      audio.loop = Boolean(later);
      audio.onloadedmetadata = later ? null : function () {
        if (!isFinite(audio.duration) || audio.duration <= 0) return;
        point = audio.duration * SONG_START;
        audio.currentTime = point;
      };
      // Al repetirse vuelve al mismo punto, no al silencio del principio.
      audio.onended = later ? null : function () {
        audio.currentTime = point;
        start();
      };
      audio.src = options.streamUrl(id);
      start();
      if (later) later.then(function (url) {
        if (closed || asleep() || playing !== id || !url) return;
        audio.src = url;
        start();
      }).catch(function () { /* Suena desde el principio. */ });
    }

    function start() {
      var started = audio.play();
      if (started && started.catch) started.catch(function () { /* Sin música se ve igual. */ });
    }

    var asked = 0;
    function playLookup(finder, item) {
      if (!finder) return;
      var at = index;
      var mine = ++asked;
      var skip = (data.top_tracks || []).slice(0, 3).map(function (track) { return track.track_id; });
      finder(item, skip).then(function (id) {
        // Solo manda la última petición.
        if (!closed && at === index && mine === asked && id) play(id);
      }).catch(function () { /* Sigue la música anterior. */ });
    }

    if (audio) {
      audio.volume = VOLUME / 100; // iOS lo ignora
      audio.ontimeupdate = function () { if (asleep()) audio.pause(); };
      if (options.extraSongs) {
        options.extraSongs().then(function (ids) {
          tracks = soundtrack(slides, data, ids);
        }).catch(function () { /* Bastan las canciones del año. */ });
      }
    }

    function toggleMute() {
      muted = !muted;
      audio.muted = muted;
      muteButton.classList.toggle('is-off', muted);
      muteButton.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar');
    }

    function setHeld(value) {
      held = value;
      pauseButton.textContent = held ? '▶' : '❚❚';
      pauseButton.setAttribute('aria-label', held ? 'Continuar' : 'Pausar');
      overlay.classList.toggle('is-held', held);
    }

    // ---------- Portadas ----------

    function urlOf(kind, item) {
      var key = kind + '\n' + nameOf(kind, item) + '\n' + (item.artist || '');
      if (!urls[key]) {
        urls[key] = options.coverUrl ? Promise.resolve(options.coverUrl(kind, item)).catch(function () {
          delete urls[key];
          return null;
        }) : Promise.resolve(null);
      }
      return urls[key];
    }

    // Hasta que llega la portada (o si no existe) se ve la inicial.
    function picture(kind, item, className) {
      var holder = node('span', 'wx-art ' + (className || ''));
      add(holder, 'i', '', Array.from(String(nameOf(kind, item) || '?'))[0].toUpperCase());
      urlOf(kind, item).then(function (url) {
        if (!url) return;
        var image = node('img', '');
        image.alt = '';
        image.draggable = false;
        image.onerror = function () { image.remove(); };
        image.src = url;
        holder.appendChild(image);
      });
      return holder;
    }

    // Solo imágenes del perfil. El fondo no revela las cartas ni el podio antes de tiempo.
    function backdrop(kind, item) {
      if (!item) return;
      var layer = effect('wx-photo');
      layer.setAttribute('aria-hidden', 'true');
      layer.appendChild(picture(kind, item));
    }

    function gallery(page, kind, items, style) {
      if (!items.length) return;
      var group = add(page, 'div', 'wx-gallery ' + style);
      group.setAttribute('aria-hidden', 'true');
      items.forEach(function (item, position) {
        var tile = picture(kind, item);
        tile.style.animationDelay = (position * 0.045) + 's';
        group.appendChild(tile);
      });
    }

    function poolImage(position) {
      var image = node('span', 'wx-art');
      if (pool.length) {
        var picture = add(image, 'img', '');
        picture.alt = '';
        picture.src = pool[position % pool.length];
      }
      return image;
    }

    // Portadas de relleno para las búsquedas: las del año y algunas de la biblioteca.
    (data.top_tracks || []).slice(0, 20).forEach(function (song) {
      urlOf('tracks', song).then(function (url) {
        if (url && pool.indexOf(url) < 0) pool.push(url);
      });
    });
    if (options.covers) {
      options.covers().then(function (images) {
        images.forEach(function (image) { if (image.src) pool.push(image.src); });
      }).catch(function () { /* Bastan las del año. */ });
    }

    // ---------- Piezas ----------

    // Cada bloque entra un poco después que el anterior.
    function rise(element, order) {
      element.classList.add('wx-rise');
      element.style.animationDelay = (order * 0.14) + 's';
      return element;
    }

    function text(parent, className, value, order) {
      return rise(add(parent, 'p', className, value), order === undefined ? parent.children.length : order);
    }

    function action(parent, label, run, className) {
      var button = add(parent, 'button', 'wx-button ' + (className || ''), label);
      button.type = 'button';
      button.addEventListener('click', function (event) {
        event.stopPropagation();
        run(button);
      });
      return button;
    }

    function countUp(element, target, ms) {
      if (still) {
        element.textContent = number(target);
        return;
      }
      element.textContent = '0';
      var start = Date.now();
      var timer = root.setInterval(function () {
        var progress = Math.min(1, (Date.now() - start) / ms);
        element.textContent = number(target * (1 - Math.pow(1 - progress, 4)));
        if (progress >= 1) root.clearInterval(timer);
      }, 33);
      timers.push(timer);
    }

    function equalizer(parent, amount) {
      var wave = add(parent, 'div', 'wx-wave');
      wave.setAttribute('aria-hidden', 'true');
      for (var bar = 0; bar < amount; bar += 1) {
        var piece = add(wave, 'span', '');
        piece.style.height = 25 + (bar * 53 % 76) + '%';
        piece.style.animationDelay = (bar * 7 % 13) * -0.11 + 's';
      }
      return wave;
    }

    // Los efectos cubren toda la pantalla, cabecera incluida.
    function effect(className) {
      return add(frame, 'div', className + ' wx-fx');
    }

    function clearEffects() {
      Array.prototype.slice.call(frame.children).forEach(function (item) {
        if ((' ' + item.className + ' ').indexOf(' wx-fx ') >= 0) item.remove();
      });
    }

    function confetti(amount) {
      if (still) return;
      var rain = effect('wx-confetti');
      rain.setAttribute('aria-hidden', 'true');
      for (var piece = 0; piece < amount; piece += 1) {
        var bit = add(rain, 'span', 'is-' + (piece % 4));
        bit.style.left = (piece * 37 % 100) + '%';
        bit.style.animationDelay = (piece % 11) * 0.13 + 's';
        bit.style.animationDuration = 2.4 + (piece % 5) * 0.4 + 's';
      }
    }

    function rows(parent, kind, items, counts) {
      var list = add(parent, 'ol', 'wx-list');
      items.forEach(function (item, position) {
        var row = rise(add(list, 'li', 'wx-row'), Math.min(position + 1, 8) * 0.5);
        add(row, 'span', 'wx-rank', String(position + 1));
        row.appendChild(picture(kind, item, kind === 'artists' ? 'is-round' : ''));
        var copy = add(row, 'span', 'wx-row-copy');
        add(copy, 'strong', '', nameOf(kind, item));
        if (kind !== 'artists') add(copy, 'span', '', item.artist);
        if (counts) add(row, 'span', 'wx-row-count', number(item.listen_count));
      });
      return list;
    }

    // La lista completa se abre encima de la historia.
    function showList(title, kind, items) {
      panel = true;
      share(null);
      clearEffects();
      stage.textContent = '';
      var page = add(stage, 'div', 'wx-page is-list');
      add(page, 'p', 'wx-kicker', 'Ordenado por escuchas');
      add(page, 'h2', 'wx-title', title);
      var scroll = add(page, 'div', 'wx-scroll');
      rows(scroll, kind, items, true);
      action(page, 'Volver', function () { closePanel(); }, 'is-main').focus({ preventScroll: true });
    }

    function closePanel() {
      panel = false;
      render();
    }

    // ---------- Podio de canciones ----------

    function songPlate(page, slide) {
      if (slide.place !== 1) backdrop('tracks', slide.song);
      var plate = add(page, 'div', 'wx-plate');
      rise(add(plate, 'p', 'wx-place', '#' + slide.place), 0);
      rise(add(plate, 'h2', 'wx-title', slide.song.title), 2);
      rise(add(plate, 'p', 'wx-artist', slide.song.artist), 3);
    }

    function shareSong(slide, kicker) {
      share({ kicker: kicker, image: { kind: 'tracks', item: slide.song }, rank: '#' + slide.place,
        title: slide.song.title, subtitle: slide.song.artist });
    }

    // 3: un mazo de cromos que pasa hasta que sale el tuyo.
    function third(page, slide) {
      text(page, 'wx-kicker', 'Buscando entre tus cromos…', 0);
      var album = add(page, 'div', 'wx-lanes');
      var cards = [];
      for (var lane = 0; lane < 3; lane += 1) {
        var strip = add(add(album, 'div', 'wx-lane is-' + lane), 'div', 'wx-strip');
        for (var card = 0; card < 12; card += 1) {
          var sticker = poolImage(lane * 4 + card % 6);
          strip.appendChild(sticker);
          cards.push(sticker);
        }
      }
      var steps = [];
      for (var flash = 0; flash < 14; flash += 1) {
        (function (turn) {
          steps.push([500 + turn * 170 + turn * turn * 9, function () {
            cards.forEach(function (item) { item.classList.remove('is-lit'); });
            cards[(turn * 17 + 5) % cards.length].classList.add('is-lit');
          }]);
        })(flash);
      }
      sequence(page, 'Descubrir la número 3', steps, { at: 5000, run: function () {
        page.textContent = '';
        text(page, 'wx-kicker', 'Tu tercera canción más escuchada', 0);
        var sticker = add(page, 'div', 'wx-sticker');
        sticker.appendChild(picture('tracks', slide.song));
        add(sticker, 'span', 'wx-sticker-tag', 'CROMO N.º 3');
        songPlate(page, slide);
        shareSong(slide, 'Mi tercera canción más escuchada');
        play(slide.song.track_id);
      } });
    }

    // 2: un sonar que va apagando portadas hasta dejar una.
    function second(page, slide) {
      text(page, 'wx-kicker', 'Solo queda una por encima. ¿Quién es la segunda?', 0);
      var radar = add(page, 'div', 'wx-radar');
      add(radar, 'span', 'wx-sweep');
      var dots = [];
      for (var dot = 0; dot < 10; dot += 1) {
        var echo = poolImage(dot + 3);
        var angle = dot * 2.4;
        var reach = 22 + (dot % 3) * 12;
        echo.style.left = (50 + Math.cos(angle) * reach) + '%';
        echo.style.top = (50 + Math.sin(angle) * reach) + '%';
        radar.appendChild(echo);
        dots.push(echo);
      }
      var core = add(radar, 'span', 'wx-core', '?');
      var steps = dots.map(function (echo, position) {
        return [900 + position * 330, function () { echo.classList.add('is-gone'); }];
      });
      sequence(page, 'Descubrir la número 2', steps, { at: 4900, run: function () {
        page.textContent = '';
        text(page, 'wx-kicker', 'Tu segunda canción más escuchada', 0);
        var disc = add(page, 'div', 'wx-record');
        add(disc, 'span', 'wx-vinyl');
        disc.appendChild(picture('tracks', slide.song));
        songPlate(page, slide);
        shareSong(slide, 'Mi segunda canción más escuchada');
        play(slide.song.track_id);
      } });
      return core;
    }

    // 1: sala a oscuras, 3-2-1, destello y la portada a toda pantalla.
    function winner(page, slide) {
      frame.classList.add('is-cinema');
      text(page, 'wx-kicker', 'Y la que no pudiste soltar…', 0);
      var count = add(page, 'p', 'wx-countdown', '');
      play('');
      var steps = [3, 2, 1].map(function (value, position) {
        return [1400 + position * 1000, function () {
          count.textContent = String(value);
          count.classList.remove('is-beat');
          void count.offsetWidth;
          count.classList.add('is-beat');
        }];
      });
      sequence(page, 'Descubrir tu número 1', steps, { at: 4500, run: function () {
        page.textContent = '';
        frame.classList.remove('is-cinema');
        var scene = effect('wx-scene');
        scene.setAttribute('aria-hidden', 'true');
        scene.appendChild(picture('tracks', slide.song));
        if (!still) effect('wx-flash');
        urlOf('tracks', slide.song).then(tint);
        text(page, 'wx-kicker', 'Tu canción número 1 de ' + data.year, 0);
        var crown = add(page, 'div', 'wx-champion');
        add(crown, 'span', 'wx-rays');
        crown.appendChild(picture('tracks', slide.song));
        songPlate(page, slide);
        confetti(60);
        shareSong(slide, 'Mi canción número 1 de ' + data.year);
        play(slide.song.track_id);
      } });
    }

    // El color dominante de la portada tiñe su historia.
    function tint(url) {
      if (!url) return;
      var at = index;
      var image = new root.Image();
      image.crossOrigin = 'anonymous';
      image.onload = function () {
        try {
          var canvas = document.createElement('canvas');
          canvas.width = canvas.height = 12;
          var context = canvas.getContext('2d');
          context.drawImage(image, 0, 0, 12, 12);
          var pixels = context.getImageData(0, 0, 12, 12).data;
          var best = [255, 200, 80];
          var score = -1;
          for (var i = 0; i < pixels.length; i += 4) {
            var high = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
            var low = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
            if ((high - low) * high > score) {
              score = (high - low) * high;
              best = [pixels[i], pixels[i + 1], pixels[i + 2]];
            }
          }
          if (at === index && !closed) frame.style.setProperty('--c1', best.join(','));
        } catch (error) { /* Portada sin permiso de lectura: se queda el tema. */ }
      };
      image.src = url;
    }

    // ---------- Álbumes que se apartan ----------

    function crate(page, slide) {
      text(page, 'wx-kicker', 'Tus tres álbumes del año', 0);
      text(page, 'wx-hint', slide.items.length > 1 ? 'Arrastra las portadas para ver qué hay detrás' : '', 1);
      var box = add(page, 'div', 'wx-crate');
      box.setAttribute('data-hold', '');
      var caption = add(page, 'div', 'wx-caption');
      var sleeves = slide.items.map(function (album, rank) {
        var sleeve = node('div', 'wx-sleeve is-' + rank);
        sleeve.appendChild(picture('albums', album));
        add(sleeve, 'span', 'wx-sleeve-rank', String(rank + 1));
        return { element: sleeve, album: album, rank: rank, moved: false, x: 0, y: 0 };
      });
      // La número uno queda al fondo.
      sleeves.forEach(function (sleeve) { box.appendChild(sleeve.element); });
      var button = slide.items.length > 1 ? action(page, 'Apartar portada', function () {
        var front = frontSleeve();
        if (front) move(front, (front.rank % 2 ? 1 : -1) * box.clientWidth * 0.42, front.rank * 8);
        else sleeves.forEach(function (sleeve) { move(sleeve, 0, 0); });
      }) : null;

      // La que se ve delante y tiene otra detrás.
      function frontSleeve() {
        for (var rank = sleeves.length - 1; rank > 0; rank -= 1) {
          if (!sleeves[rank].moved) return sleeves[rank];
        }
        return null;
      }

      function place(sleeve) {
        var turn = sleeve.moved ? (sleeve.x < 0 ? -14 : 14) : 0;
        sleeve.element.style.transform = sleeve.moved
          ? 'translate(' + sleeve.x + 'px,' + sleeve.y + 'px) rotate(' + turn + 'deg) scale(.62)' : '';
        sleeve.element.classList.toggle('is-moved', sleeve.moved);
      }

      var heard = null;
      // Suena el disco que está delante: al entrar, el tercero.
      function describe() {
        var front = sleeves.slice().reverse().filter(function (sleeve) { return !sleeve.moved; })[0] || sleeves[0];
        if (front !== heard) {
          heard = front;
          var previous = frame.querySelector('.wx-photo');
          if (previous) previous.remove();
          backdrop('albums', front.album);
          playLookup(options.albumSong, front.album);
        }
        caption.textContent = '';
        add(caption, 'p', 'wx-place is-small', '#' + (front.rank + 1));
        add(caption, 'h2', 'wx-title is-medium', front.album.name);
        add(caption, 'p', 'wx-artist', front.album.artist);
        if (button) button.textContent = frontSleeve() ? 'Apartar portada' : 'Volver a apilar';
      }

      function move(sleeve, x, y) {
        sleeve.x = x;
        sleeve.y = y;
        sleeve.moved = Math.abs(x) > box.clientWidth * 0.2 || Math.abs(y) > box.clientHeight * 0.2;
        if (!sleeve.moved) sleeve.x = sleeve.y = 0;
        sleeve.x = Math.max(-box.clientWidth * 0.4, Math.min(box.clientWidth * 0.4, sleeve.x));
        sleeve.y = Math.max(-box.clientHeight * 0.25, Math.min(box.clientHeight * 0.25, sleeve.y));
        place(sleeve);
        describe();
      }

      sleeves.forEach(function (sleeve) {
        var drag = null;
        sleeve.element.addEventListener('pointerdown', function (event) {
          drag = { x: event.clientX - sleeve.x, y: event.clientY - sleeve.y };
          sleeve.element.classList.add('is-dragging');
          if (sleeve.element.setPointerCapture) sleeve.element.setPointerCapture(event.pointerId);
          event.preventDefault();
        });
        sleeve.element.addEventListener('pointermove', function (event) {
          if (!drag) return;
          sleeve.x = event.clientX - drag.x;
          sleeve.y = event.clientY - drag.y;
          sleeve.element.style.transform = 'translate(' + sleeve.x + 'px,' + sleeve.y + 'px) rotate(' +
            (sleeve.x / 18) + 'deg)';
        });
        function drop() {
          if (!drag) return;
          drag = null;
          sleeve.element.classList.remove('is-dragging');
          move(sleeve, sleeve.x, sleeve.y);
        }
        sleeve.element.addEventListener('pointerup', drop);
        sleeve.element.addEventListener('pointercancel', drop);
      });
      describe();
      share({ kicker: 'Mis tres álbumes del año', covers: slide.items.map(function (album) {
        return { kind: 'albums', item: album };
      }), rows: rankedRows('albums', slide.items) });
    }

    // ---------- Cromos de artista ----------

    function cardStrip(card, rank) {
      var strip = add(card, 'div', 'wx-card-strip');
      add(strip, 'b', '', 'SONARIS');
      add(strip, 'span', '', 'WRAPPED');
      add(strip, 'em', '', 'ARTISTA N.º ' + rank);
      add(card, 'span', 'wx-card-shine');
    }

    function artistCard(artist, rank) {
      var card = node('div', 'wx-card' + (rank === 1 ? ' is-gold' : ''));
      var face = add(card, 'div', 'wx-card-face');
      face.appendChild(picture('artists', artist, 'wx-card-photo'));
      add(face, 'span', 'wx-card-rank', '#' + rank);
      var name = add(face, 'span', 'wx-card-name', artist.name);
      // La palabra más larga tiene que caber sin partirse.
      name.style.setProperty('--fit', fit(artist.name, 7));
      cardStrip(card, rank);
      return card;
    }

    // El reverso: el marco de Sonaris, sin nada que delate de quién es.
    function cardBack(rank) {
      var card = node('div', 'wx-card is-back' + (rank === 1 ? ' is-gold' : ''));
      var face = add(card, 'div', 'wx-card-face');
      var crest = add(face, 'img', 'wx-card-crest');
      crest.alt = '';
      crest.draggable = false;
      crest.src = logoUrl;
      add(face, 'span', 'wx-card-rank', '#' + rank);
      cardStrip(card, rank);
      return card;
    }

    // El sobre: tira superior que se rompe, cuerpo metálico y la luz que sale al abrirlo.
    function buildPack(page, total) {
      var button = add(page, 'button', 'wx-pack' + (total === 1 ? ' is-gold' : ''));
      button.type = 'button';
      button.setAttribute('aria-label', 'Abrir el sobre de tus artistas');
      add(button, 'span', 'wx-pack-beam');
      var body = add(button, 'span', 'wx-pack-body');
      var logo = add(body, 'img', 'wx-pack-logo');
      logo.alt = '';
      logo.draggable = false;
      logo.src = logoUrl;
      add(body, 'b', '', 'SONARIS');
      add(body, 'span', 'wx-pack-band', 'WRAPPED ' + data.year);
      add(body, 'span', 'wx-pack-title', total === 1 ? 'N.º 1' : 'TOP ' + total);
      add(body, 'em', '', total === 1 ? 'TU ARTISTA' : 'TUS ARTISTAS');
      add(body, 'span', 'wx-pack-stars', '★ ★ ★ ★ ★');
      add(body, 'span', 'wx-pack-shine');
      add(button, 'span', 'wx-pack-top');
      return button;
    }

    // Un solo sobre: del 5.º al 1.º, pasando cada carta con el dedo. El primero tiene su ceremonia.
    function artistsStory(page, slide) {
      var total = slide.items.length;
      var position = total - 1;
      var busy = false;

      function clear() {
        busy = false;
        share(null);
        clearEffects();
        page.textContent = '';
        frame.classList.remove('is-gold');
        page.style.removeProperty('--u');
        refit = null;
      }

      function sealed() {
        clear();
        position = total - 1;
        text(page, 'wx-kicker', 'Tus artistas del año', 0);
        var envelope = buildPack(page, total);
        add(page, 'p', 'wx-hint', total === 1 ? 'Toca el sobre para abrirlo'
          : total + ' cartas dentro. Toca el sobre para abrirlo');
        envelope.addEventListener('click', function (event) {
          event.stopPropagation();
          if (busy) return;
          busy = true;
          envelope.classList.add('is-opening');
          if (still) return reveal();
          later(reveal, total === 1 ? 2200 : 1350);
        });
      }

      function reveal() {
        var rank = position + 1;
        var artist = slide.items[position];
        clear();
        var gold = rank === 1;
        frame.classList.toggle('is-gold', gold);
        backdrop('artists', artist);
        text(page, 'wx-kicker', gold ? 'Tu artista del año' : 'Carta ' + (total - position) + ' de ' + total, 0);
        var deck = add(page, 'div', 'wx-deck');
        if (gold) {
          add(deck, 'span', 'wx-rays');
          if (!still) effect('wx-flash');
          confetti(70);
        }
        // Debajo espera la siguiente, boca abajo.
        if (position) deck.appendChild(cardBack(rank - 1)).classList.add('is-next');
        var holder = add(deck, 'div', 'wx-card-holder' + (gold ? ' is-gold' : position === total - 1 ? ' is-fresh' : ''));
        holder.appendChild(artistCard(artist, rank));
        var button = action(page, position ? 'Siguiente carta' : 'Ver mi colección', function () {
          if (position) pass(holder, -1);
          else collection();
        }, 'is-main' + (gold ? ' is-late' : ''));
        if (position) {
          text(page, 'wx-hint', 'Desliza la carta para ver la siguiente', 0);
          swipeable(holder);
        }
        share({ card: { item: artist, rank: rank }, kicker: 'Mi artista n.º ' + rank });
        playLookup(options.artistSong, artist);
        return button;
      }

      // La carta sale por un lado y queda el reverso de la siguiente.
      function pass(holder, side) {
        if (busy) return;
        busy = true;
        share(null);
        position -= 1;
        if (still) return reveal();
        holder.classList.add('is-leaving');
        holder.style.transform = 'translateX(' + side * 130 + '%) rotate(' + side * 18 + 'deg)';
        later(waiting, 320);
      }

      function waiting() {
        var rank = position + 1;
        clear();
        busy = true;
        frame.classList.toggle('is-gold', rank === 1);
        text(page, 'wx-kicker', rank === 1 ? 'La última carta. Tu artista del año' : 'Carta ' + (total - position) +
          ' de ' + total, 0).style.animationDelay = '0s';
        var deck = add(page, 'div', 'wx-deck');
        var back = deck.appendChild(cardBack(rank));
        if (rank === 1) back.classList.add('is-charging');
        later(reveal, rank === 1 ? 2200 : 650);
      }

      function swipeable(holder) {
        var from = null;
        var moved = 0;
        holder.setAttribute('data-hold', '');
        holder.addEventListener('pointerdown', function (event) {
          if (busy) return;
          from = event.clientX;
          moved = 0;
          holder.classList.add('is-dragging');
          if (holder.setPointerCapture) holder.setPointerCapture(event.pointerId);
          event.preventDefault();
        });
        holder.addEventListener('pointermove', function (event) {
          if (from === null) return;
          moved = event.clientX - from;
          holder.style.transform = 'translateX(' + moved + 'px) rotate(' + moved / 22 + 'deg)';
        });
        function drop(event) {
          if (from === null) return;
          from = null;
          holder.classList.remove('is-dragging');
          if (event.type === 'pointerup' && Math.abs(moved) > holder.clientWidth * 0.25) pass(holder, moved < 0 ? -1 : 1);
          else holder.style.transform = '';
        }
        holder.addEventListener('pointerup', drop);
        holder.addEventListener('pointercancel', drop);
      }

      function collection() {
        clear();
        text(page, 'wx-kicker', 'Tu colección ' + data.year, 0);
        var album = add(page, 'div', 'wx-collection');
        slide.items.forEach(function (artist, rank) {
          album.appendChild(rise(artistCard(artist, rank + 1), rank + 1));
        });
        var again = action(page, 'Abrir de nuevo', sealed);
        refit = function () { shrinkToFit(page, again); };
        refit();
        share({ kicker: 'Mis artistas de ' + data.year, cards: slide.items.map(function (artist, rank) {
          return { item: artist, rank: rank + 1 };
        }) });
      }

      sealed();
    }

    // ---------- Playlist ----------

    function playlist(page, slide) {
      var name = PLAYLIST + data.year;
      text(page, 'wx-kicker', 'Llévate tu año puesto', 0);
      backdrop('tracks', slide.items[0]);
      var fan = add(page, 'div', 'wx-fan');
      slide.items.slice(0, 5).forEach(function (song, position) {
        var cover = picture('tracks', song, 'is-' + position);
        fan.appendChild(cover);
      });
      text(page, 'wx-title is-medium', name, 2);
      var count = Math.min(70, (data.playlist_tracks || []).length);
      var subtitle = count > 1 ? 'Hasta ' + count + ' canciones en el orden de tu ranking' :
        (count ? 'Tu canción del año' : 'Tu música del año');
      text(page, 'wx-artist', subtitle, 3);
      share({ kicker: 'Mi playlist del año', title: name,
        covers: slide.items.slice(0, 5).map(function (song) { return { kind: 'tracks', item: song }; }),
        rows: rankedRows('tracks', slide.items) });
      var status = add(page, 'p', 'wx-hint');
      status.setAttribute('role', 'status');
      if (!Array.isArray(data.playlist_tracks)) {
        status.textContent = 'Actualiza Sonaris Listen en el servidor para crear la playlist de hasta 70 canciones.';
        return;
      }
      if (!options.playlistApi || !data.playlist_tracks.length) {
        status.textContent = 'No hay canciones disponibles para esta playlist.';
        return;
      }
      var existing = null;
      var button = action(page, 'Crear mi playlist del año', function () {
        if (button.disabled) return;
        if (existing) {
          button.hidden = true;
          button.disabled = true;
          status.textContent = '¿Sustituir todas las canciones de «' + name + '» por tu ranking?';
          var cancel = action(page, 'Cancelar', function () {
            dismiss();
            status.textContent = 'Tu playlist sigue igual.';
            button.focus();
          });
          var confirm = action(page, 'Sí, sustituir canciones', function () {
            dismiss();
            save(existing);
          }, 'is-main');
          var dismiss = function () {
            cancel.remove();
            confirm.remove();
            button.disabled = false;
            button.hidden = false;
          };
          cancel.focus();
        } else save(null);
      }, 'is-main');

      function save(id) {
        button.disabled = true;
        button.textContent = 'Comprobando canciones…';
        status.textContent = '';
        savePlaylist(options, id).then(function (result) {
          button.disabled = false;
          if (result.existing) {
            existing = result.existing;
            button.textContent = 'Actualizar playlist';
            status.textContent = 'Ya tienes «' + name + '». Puedes actualizarla con hasta 70 canciones.';
          } else if (result.busy || result.changed || result.unknownOwner) {
            existing = null;
            button.textContent = 'Volver a comprobar';
            status.textContent = result.busy ? 'Ya hay una operación en curso.' :
              'La playlist ha cambiado o no se ha podido verificar su propietario.';
          } else {
            button.disabled = true;
            button.textContent = result.count ? '✓ Guardada en tu biblioteca' : 'Sin canciones disponibles';
            status.textContent = result.count ? result.count + plural(result.count, ' canción guardada.', ' canciones guardadas.') :
              'No se ha creado ni modificado ninguna playlist.';
            if (result.omitted) status.textContent += ' Omitidas: ' + result.omitted + '.';
            if (result.count) confetti(30);
          }
        }, function () {
          button.disabled = false;
          existing = null;
          button.textContent = 'Reintentar';
          status.textContent = options.playlistCurrent() ?
            'No se pudo confirmar el guardado. Comprueba la conexión y tu biblioteca antes de reintentar.' :
            'El perfil o la edición ha cambiado. Vuelve a abrir el Wrapped.';
        });
      }
    }

    // ---------- Cofre y estado musical ----------

    // Dibujo propio: cofre de nogal con herrajes de latón, tapa abovedada, terciopelo y tesoro.
    function chestArt() {
      var gradient = function (id, stops, across) {
        return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (across ? 1 : 0) + '" y2="' + (across ? 0 : 1) + '">' +
          stops.map(function (stop) { return '<stop offset="' + stop[0] + '" stop-color="' + stop[1] + '"/>'; }).join('') +
          '</linearGradient>';
      };
      var radial = function (id, stops, at) {
        return '<radialGradient id="' + id + '"' + (at || '') + '>' +
          stops.map(function (stop) {
            return '<stop offset="' + stop[0] + '" stop-color="' + stop[1] + '" stop-opacity="' +
              (stop[2] === undefined ? 1 : stop[2]) + '"/>';
          }).join('') + '</radialGradient>';
      };
      var path = function (d, fill, extra) { return '<path d="' + d + '" fill="' + fill + '" ' + (extra || '') + '/>'; };
      var brass = 'stroke="#4a2c05" stroke-width="1.4"';
      var grain = function (top, bottom) {
        var lines = '';
        for (var line = 0; line < 22; line += 1) {
          lines += 'M' + (36 + line * 53 % 128) + ' ' + (top + line * 37 % (bottom - top)) + 'q' + (9 + line % 5 * 3) + ' ' +
            (line % 2 ? 2.4 : -2.4) + ' ' + (22 + line % 7 * 6) + ' 0';
        }
        return path(lines, 'none', 'stroke="#1d0b03" stroke-width="1" opacity=".5"');
      };
      var rivet = function (x, y) {
        return '<circle cx="' + x + '" cy="' + (y + 0.8) + '" r="3.2" fill="#2a1602" opacity=".7"/>' +
          '<circle cx="' + x + '" cy="' + y + '" r="2.9" fill="url(#wxcStud)"/>';
      };
      var band = function (x, y, height) {
        var studs = '';
        for (var at = y + 7; at < y + height - 3; at += 17) studs += rivet(x + 8, at);
        return '<rect x="' + x + '" y="' + y + '" width="16" height="' + height + '" fill="url(#wxcBrass)" ' + brass + '/>' +
          path('M' + (x + 3) + ' ' + y + 'v' + height, 'none', 'stroke="#fff6c8" stroke-width="1.4" opacity=".7"') + studs;
      };
      var coin = function (x, y, turn) {
        return '<g transform="rotate(' + turn + ' ' + x + ' ' + y + ')">' +
          '<ellipse cx="' + x + '" cy="' + (y + 2.2) + '" rx="10" ry="5.6" fill="#7a4d06"/>' +
          '<ellipse cx="' + x + '" cy="' + y + '" rx="10" ry="5.6" fill="url(#wxcCoin)" stroke="#8a5a08" stroke-width=".8"/>' +
          '<ellipse cx="' + x + '" cy="' + y + '" rx="6.4" ry="3.3" fill="none" stroke="#a86d0c" stroke-width=".8"/></g>';
      };
      var coins = '';
      for (var i = 0; i < 40; i += 1) {
        var x = 52 + i * 41 % 136;
        var heap = Math.max(6, Math.round(24 - Math.abs(x - 120) / 4));
        coins += coin(x, 104 - i * 17 % heap - i % 3 * 2, i * 23 % 40 - 20);
      }
      var gem = function (x, y, size, color) {
        return path('M' + (x - size) + ' ' + y + 'l' + size * 0.45 + ' ' + -size * 0.7 + 'h' + size * 1.1 + 'l' + size * 0.45 +
          ' ' + size * 0.7 + 'l' + -size + ' ' + size * 1.1 + 'Z', color, 'stroke="#fff" stroke-width=".9"') +
          path('M' + (x - size) + ' ' + y + 'h' + size * 2 + 'M' + (x - size * 0.55) + ' ' + (y - size * 0.7) + 'L' + x + ' ' +
            (y + size * 1.1) + 'L' + (x + size * 0.55) + ' ' + (y - size * 0.7), 'none',
            'stroke="#fff" stroke-width=".7" opacity=".75"');
      };
      // Voluta de filigrana; `side` -1 la refleja.
      var scroll = function (x, y, side) {
        var d = 'M' + x + ' ' + y + 'c' + 14 * side + ' -2 ' + 18 * side + ' 8 ' + 10 * side + ' 12c' + -7 * side + ' 3 ' +
          -11 * side + ' -5 ' + -4 * side + ' -7M' + x + ' ' + y + 'c' + 10 * side + ' -12 ' + 24 * side + ' -9 ' +
          26 * side + ' 0';
        return path(d, 'none', 'stroke="#3a2002" stroke-width="3.4" stroke-linecap="round"') +
          path(d, 'none', 'stroke="url(#wxcRail)" stroke-width="1.8" stroke-linecap="round"');
      };
      var jewel = function (x, y, r, color) {
        return '<circle cx="' + x + '" cy="' + y + '" r="' + (r + 2) + '" fill="url(#wxcStud)" stroke="#4a2c05"/>' +
          '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + color + '"/>' +
          '<circle cx="' + (x - r * 0.35) + '" cy="' + (y - r * 0.35) + '" r="' + r * 0.32 + '" fill="#fff" opacity=".9"/>';
      };
      var note = function (x, y, color) {
        var stem = 'M' + (x + 4.6) + ' ' + y + 'v-15q7 1 9 8';
        return path(stem, 'none', 'stroke="#4a2c05" stroke-width="4.4" stroke-linecap="round"') +
          path(stem, 'none', 'stroke="' + color + '" stroke-width="2.4" stroke-linecap="round"') +
          '<ellipse cx="' + x + '" cy="' + (y + 1) + '" rx="5.4" ry="4" fill="' + color + '" stroke="#4a2c05"/>';
      };
      var crown = path('M88 80l-4-30 13 12 9-20 9 20 13-12-4 30Z', 'url(#wxcBrass)', 'stroke="#4a2c05" stroke-width="1.6"') +
        '<rect x="87" y="76" width="38" height="9" rx="3" fill="url(#wxcRail)" ' + brass + '/>' +
        jewel(84, 49, 2.4, '#ff4f78') + jewel(106, 40, 2.8, '#4fe0ff') + jewel(128, 49, 2.4, '#ff4f78') +
        jewel(106, 80.5, 2.2, '#7ee04a');
      var record = '<circle cx="170" cy="70" r="25" fill="url(#wxcCoin)" stroke="#7a4d06" stroke-width="1.6"/>' +
        '<circle cx="170" cy="70" r="19" fill="none" stroke="#a86d0c"/><circle cx="170" cy="70" r="14" fill="none" stroke="#a86d0c"/>' +
        '<circle cx="170" cy="70" r="8" fill="#a4245c" stroke="#4a2c05"/><circle cx="170" cy="70" r="2" fill="#fff6cf"/>' +
        path('M153 60q6-12 18-13', 'none', 'stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".8"');
      var spill = coin(44, 104, -18) + coin(58, 106, 12) + coin(184, 105, -8) + coin(197, 103, 22) +
        coin(18, 182, -14) + coin(30, 186, 10) + coin(24, 177, 4) + coin(12, 189, 20) + coin(214, 184, -20) +
        coin(228, 188, 8) + coin(221, 178, 16) + jewel(40, 188, 3.6, '#e8397f') + jewel(204, 190, 3.2, '#38d6ef');
      var pearls = '';
      for (var p = 0; p < 17; p += 1) {
        pearls += '<circle cx="' + (150 + p * 3.4) + '" cy="' + (92 + Math.round(Math.sin(p / 5.2) * 24)) +
          '" r="2.3" fill="url(#wxcPearl)"/>';
      }

      return '<svg viewBox="0 0 240 200" aria-hidden="true"><defs>' +
        gradient('wxcWood', [[0, '#8a4a20'], [0.45, '#6b3414'], [1, '#331505']]) +
        gradient('wxcSide', [[0, '#5a2b10'], [1, '#1f0c02']]) +
        gradient('wxcDome', [[0, '#3a1806'], [0.28, '#a9622c'], [0.55, '#71391a'], [1, '#2c1204']]) +
        gradient('wxcBrass', [[0, '#7a5010'], [0.3, '#fbe39a'], [0.55, '#c8962c'], [1, '#6a420a']], true) +
        gradient('wxcRail', [[0, '#ffeeb0'], [0.45, '#d4a237'], [1, '#6d450b']]) +
        gradient('wxcVelvet', [[0, '#2c0414'], [1, '#8a1442']]) +
        radial('wxcStud', [[0, '#fff8d8'], [0.5, '#d7a63c'], [1, '#5f3b06']], ' cx=".35" cy=".3" r=".8"') +
        radial('wxcCoin', [[0, '#fffbe0'], [0.45, '#f4c445'], [1, '#a86d0c']], ' cx=".35" cy=".3" r=".9"') +
        radial('wxcPearl', [[0, '#fff'], [1, '#b9a9c9']], ' cx=".35" cy=".3" r=".8"') +
        gradient('wxcBeam', [[0, '#ffe9a000'], [1, '#fff3c4cc']]) +
        radial('wxcGlow', [[0, '#fffbe6'], [0.5, '#ffd666', 0.75], [1, '#ffd666', 0]]) +
        '</defs>' +
        '<ellipse cx="122" cy="188" rx="108" ry="10" fill="#000" opacity=".55"/>' +
        // Tapa abierta, vista por dentro.
        '<g class="wx-lid-open">' +
        path('M34 104L26 40Q28 12 62 12H178Q212 12 214 40L206 104Z', 'url(#wxcDome)', 'stroke="url(#wxcRail)" stroke-width="7"') +
        path('M47 102L40 45Q43 25 68 25H172Q197 25 200 45L193 102Z', 'url(#wxcVelvet)', 'stroke="#2a1602" stroke-width="2"') +
        path('M72 28L68 100M104 26V100M136 26V100M168 28l4 72', 'none', 'stroke="#b8316a" stroke-width="2" opacity=".55"') +
        rivet(52, 30) + rivet(188, 30) + rivet(120, 18) +
        '<circle cx="120" cy="48" r="17" fill="none" stroke="url(#wxcRail)" stroke-width="2.4"/>' +
        note(115, 56, '#f4c445') + scroll(99, 46, -1) + scroll(141, 46, 1) + '</g>' +
        '<g class="wx-treasure"><ellipse cx="120" cy="92" rx="104" ry="44" fill="url(#wxcGlow)"/>' +
        path('M52 100L8 0H232L188 100Z', 'url(#wxcBeam)', 'opacity=".7"') + record + crown + coins +
        gem(76, 84, 11, '#38d6ef') + gem(150, 78, 13, '#e8397f') + gem(116, 76, 9, '#7ee04a') + gem(178, 92, 7, '#9b6bff') +
        pearls + note(52, 52, '#ffd666') + note(196, 34, '#ff8ac8') + note(78, 22, '#6ef0ff') + '</g>' +
        // Cuerpo: frente de tres tablas y un costado en sombra.
        path('M206 104l18-10v66l-18 18Z', 'url(#wxcSide)', 'stroke="#1a0901" stroke-width="2"') +
        path('M34 104H206V172Q206 178 200 178H40Q34 178 34 172Z', 'url(#wxcWood)', 'stroke="#1a0901" stroke-width="2"') +
        grain(110, 170) +
        path('M34 128H206M34 152H206M206 128l18-11M206 152l18-13', 'none', 'stroke="#180801" stroke-width="2.4"') +
        path('M34 130H206M34 154H206', 'none', 'stroke="#c58046" stroke-width="1" opacity=".5"') +
        '<rect x="30" y="170" width="180" height="11" rx="3" fill="url(#wxcRail)" ' + brass + '/>' +
        path('M210 171l16-15v8l-16 16Z', '#7a5010') +
        '<rect x="34" y="181" width="18" height="8" rx="3" fill="url(#wxcRail)"/>' +
        '<rect x="188" y="181" width="18" height="8" rx="3" fill="url(#wxcRail)"/>' +
        '<rect x="30" y="100" width="180" height="11" rx="3" fill="url(#wxcRail)" ' + brass + '/>' +
        path('M210 101l16-9v9l-16 10Z', '#7a5010') +
        band(48, 110, 62) + band(176, 110, 62) +
        scroll(94, 118, -1) + scroll(146, 118, 1) + scroll(94, 158, -1) + scroll(146, 158, 1) +
        jewel(86, 175.5, 2.6, '#38d6ef') + jewel(120, 175.5, 3, '#e8397f') + jewel(154, 175.5, 2.6, '#38d6ef') +
        path('M34 112h14v6h-8v10h-6ZM206 112h-14v6h8v10h6ZM34 170h14v-6h-8v-10h-6ZM206 170h-14v-6h8v-10h6Z',
          'url(#wxcRail)', brass) +
        // Tapa cerrada: medio barril de tablas.
        '<g class="wx-lid">' +
        path('M206 102V70Q204 42 180 34l16-8q26 8 28 38v30Z', 'url(#wxcSide)', 'stroke="#1a0901" stroke-width="2"') +
        path('M34 102V74Q34 34 76 34H164Q206 34 206 74V102Z', 'url(#wxcDome)', 'stroke="#1a0901" stroke-width="2"') +
        grain(44, 92) +
        path('M37 62H203M35 80H205M48 46H192', 'none', 'stroke="#180801" stroke-width="2.2"') +
        path('M76 34l16-8h104l-16 8Z', '#8a4a20', 'stroke="#1a0901" stroke-width="1.4"') +
        band(48, 38, 58) + band(176, 38, 58) +
        '<rect x="30" y="91" width="180" height="12" rx="3" fill="url(#wxcRail)" ' + brass + '/>' +
        scroll(99, 66, -1) + scroll(141, 66, 1) +
        '<circle cx="120" cy="64" r="20" fill="url(#wxcBrass)" stroke="#4a2c05" stroke-width="1.8"/>' +
        '<circle cx="120" cy="64" r="15" fill="url(#wxcVelvet)" stroke="#4a2c05"/>' + note(115, 72, '#ffd666') +
        jewel(120, 41, 3.4, '#38d6ef') + jewel(64, 96.5, 2.8, '#e8397f') + jewel(176, 96.5, 2.8, '#e8397f') + '</g>' +
        '<path class="wx-seam" d="M34 103H206" stroke="#fff6cf" stroke-width="4" stroke-linecap="round"/>' +
        '<g class="wx-lock">' +
        path('M100 92h40v30q0 12-20 18-20-6-20-18Z', 'url(#wxcBrass)', 'stroke="#4a2c05" stroke-width="2"') +
        path('M105 97h30v24q0 8-15 13-15-5-15-13Z', 'none', 'stroke="#7a5010" stroke-width="1.2"') +
        '<circle cx="120" cy="108" r="5.6" fill="#190901"/>' + path('M117 110h6l2.4 13h-10.8Z', '#190901') +
        rivet(106, 98) + rivet(134, 98) + '</g>' +
        '<g class="wx-treasure">' + spill + '</g></svg>';
    }

    // Tres cifras que respaldan el estado: la que lo define y dos de contexto.
    function stats(status) {
      var m = status.metrics;
      var percent = function (value) { return Math.round((value || 0) * 100) + ' %'; };
      var main = {
        fiel: ['top_artists_share', percent(m.top_artists_share), 'en tus 5 favoritos'],
        superfan: ['top_artist_share', percent(m.top_artist_share), 'en un artista'],
        bucle: ['repeat_share', percent(m.repeat_share), 'repetidas'],
        albumero: ['album_share', percent(m.album_share), 'en orden de disco'],
        explorador: ['new_artists_share', percent(m.new_artists_share), 'artistas nuevos'],
        estrenos: ['fresh_share', percent(m.fresh_share), 'recién salido'],
        nostalgico: ['old_share', percent(m.old_share), 'de hace 15 años'],
        eclectico: ['genres', number(m.genres || 0), 'géneros'],
        coleccionista: ['repeat_share', percent(1 - m.repeat_share), 'sin repetir'],
        incansable: ['days_share', percent(m.days_share), 'de los días'],
        noctambulo: ['night_share', percent(m.night_share), 'de madrugada'],
        madrugador: ['morning_share', percent(m.morning_share), 'por la mañana'],
        finde: ['weekend_share', percent(m.weekend_share), 'en finde']
      }[status.key];
      var rest = [['tracks', 'canciones'], ['artists', 'artistas'], ['minutes_per_day', 'min al día'], ['genres', 'géneros']]
        .filter(function (pair) { return m[pair[0]] > 0 && !(main && main[0] === pair[0]); })
        .map(function (pair) { return [number(m[pair[0]]), pair[1]]; });
      return (main ? [[main[1], main[2]]] : []).concat(rest).slice(0, 3);
    }

    // La tarjeta se inclina y refleja la luz según por dónde se toca.
    function tilt(card) {
      if (still) return;
      card.addEventListener('pointermove', function (event) {
        var area = card.getBoundingClientRect();
        var x = (event.clientX - area.left) / (area.width || 1) - 0.5;
        var y = (event.clientY - area.top) / (area.height || 1) - 0.5;
        card.style.setProperty('--rx', (-y * 12).toFixed(1) + 'deg');
        card.style.setProperty('--ry', (x * 16).toFixed(1) + 'deg');
        card.style.setProperty('--gx', Math.round((x + 0.5) * 100) + '%');
        card.style.setProperty('--gy', Math.round((y + 0.5) * 100) + '%');
        card.classList.add('is-held');
      });
      card.addEventListener('pointerleave', function () { card.classList.remove('is-held'); });
    }

    function relicCard(status, state) {
      var keys = Object.keys(CHEST_STATES);
      // Cuanto más marcado el rasgo, más estrellas.
      var strength = status.strength === undefined ? 0.5 : Math.max(0, Math.min(1, status.strength));
      var stars = 3 + Math.round(strength * 2);
      var relic = node('div', 'wx-relic is-' + status.key);
      relic.style.setProperty('--s1', state.colors[0]);
      relic.style.setProperty('--s2', state.colors[1]);
      var face = add(relic, 'div', 'wx-relic-face');
      var head = add(face, 'div', 'wx-relic-head');
      add(head, 'span', 'wx-relic-seal', 'RELIQUIA SONARIS');
      add(head, 'span', 'wx-relic-stars', new Array(stars + 1).join('★') + new Array(6 - stars).join('☆'));
      var picture = add(face, 'div', 'wx-relic-art');
      add(picture, 'span', 'wx-relic-scene').innerHTML = sceneArt(status.key);
      var medal = add(picture, 'div', 'wx-medal');
      add(medal, 'span', 'wx-medal-ring');
      medal.appendChild(icon(state.icon));
      add(face, 'h2', 'wx-title', state.name);
      add(face, 'p', 'wx-relic-motto', state.motto);
      add(face, 'p', 'wx-artist', reason(status));
      var figures = add(face, 'div', 'wx-stats');
      stats(status).forEach(function (figure, position) {
        var tile = rise(add(figures, 'p', ''), 4 + position);
        add(tile, 'strong', '', figure[0]);
        add(tile, 'span', '', figure[1]);
      });
      var foot = add(face, 'div', 'wx-relic-foot');
      add(foot, 'span', '', 'N.º ' + ('0' + (keys.indexOf(status.key) + 1)).slice(-2) + '/' + keys.length);
      add(foot, 'span', '', 'WRAPPED ' + data.year);
      add(relic, 'span', 'wx-relic-shine');
      add(relic, 'span', 'wx-relic-glare');
      tilt(relic);
      return relic;
    }

    function statusStory(page, slide) {
      var status = slide.status;
      var state = CHEST_STATES[status.key];
      var kicker = text(page, 'wx-kicker', 'Tu estado musical está aquí dentro', 0);
      var chest = add(page, 'div', 'wx-chest');
      chest.setAttribute('aria-hidden', 'true');
      add(chest, 'span', 'wx-chest-aura');
      add(chest, 'span', 'wx-chest-rays');
      var art = add(chest, 'span', 'wx-chest-art');
      art.innerHTML = chestArt();
      for (var spark = 0; spark < 14; spark += 1) {
        var mote = add(chest, 'span', 'wx-spark');
        var angle = spark * 2.4;
        mote.style.setProperty('--x', (Math.cos(angle) * (24 + spark * 7 % 20)).toFixed(1));
        mote.style.setProperty('--y', (-Math.abs(Math.sin(angle)) * (22 + spark * 11 % 26) - 6).toFixed(1));
        mote.style.animationDelay = (spark % 7) * 0.13 + 's';
      }
      var phase = function (name) { return function () { chest.classList.add(name); }; };
      sequence(page, 'Abrir el cofre', [[600, phase('is-shaking')], [1900, phase('is-unlocked')],
        [2500, function () {
          chest.classList.remove('is-shaking');
          chest.classList.add('is-open');
          if (!still) effect('wx-flash is-soft');
        }]], { at: 4300, run: function () {
        chest.classList.remove('is-shaking');
        ['is-open', 'is-unlocked', 'is-gone'].forEach(function (name) { chest.classList.add(name); });
        kicker.textContent = 'Tu estado musical';
        page.insertBefore(relicCard(status, state), chest);
        confetti(40);
        share({ kicker: 'Mi estado musical', icon: state.icon, colors: state.colors, title: state.name,
          subtitle: reason(status), chips: stats(status).map(function (figure) { return figure.join(' '); }) });
      } });
    }

    // ---------- Compartir ----------

    // Cada historia dice qué se vería en su imagen; sin nada, no hay botón.
    function share(value) {
      spec = value;
      if (shareButton) shareButton.hidden = !value;
    }

    function rankedRows(kind, items) {
      return items.slice(0, 5).map(function (item, position) {
        return { rank: position + 1, kind: kind, item: item, name: nameOf(kind, item),
          detail: kind === 'artists' ? '' : item.artist };
      });
    }

    // La vista previa se pone encima: al volver, la historia sigue como estaba.
    function preview(paint, shape, file) {
      var open = stage.querySelector('.wx-sheet');
      if (open) open.remove();
      panel = true;
      var sheet = add(stage, 'div', 'wx-sheet');
      var view = add(sheet, 'div', 'wx-page is-list');
      var status = add(view, 'p', 'wx-kicker', 'Preparando la imagen…');
      status.setAttribute('role', 'status');
      var backButton = action(view, 'Volver', closeSheet, 'is-quiet');
      paint().then(function (canvas) {
        if (closed || !sheet.parentNode) return;
        status.textContent = shape === 'square' ? 'Formato cuadrado' : 'Formato vertical';
        canvas.className = 'wx-canvas is-' + shape;
        view.insertBefore(canvas, backButton);
        var buttons = node('div', 'wx-actions');
        view.insertBefore(buttons, backButton);
        function run(task, done) {
          return function () {
            Promise.resolve(task(canvas, file)).then(function () {
              if (done) status.textContent = done;
            }, function () { status.textContent = 'No se pudo. Inténtalo otra vez.'; });
          };
        }
        var native = root.SonarisWrappedCard.canShare();
        var first = native ? action(buttons, 'Compartir', run(root.SonarisWrappedCard.share), 'is-main') : null;
        var save = action(buttons, 'Descargar', run(root.SonarisWrappedCard.download, 'Imagen guardada'),
          native ? '' : 'is-main');
        (first || save).focus({ preventScroll: true });
      }, function () { status.textContent = 'No se pudo crear la imagen.'; });
      backButton.focus({ preventScroll: true });
    }

    function closeSheet() {
      var sheet = stage.querySelector('.wx-sheet');
      if (sheet) sheet.remove();
      panel = false;
      if (shareButton) shareButton.focus({ preventScroll: true });
    }

    function shareStory() {
      if (!spec || panel) return;
      var story = { year: data.year };
      Object.keys(spec).forEach(function (key) { story[key] = spec[key]; });
      var icons = spec.icon ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="300" height="300">' +
        ICONS[spec.icon] + '</svg>') : null;
      var name = 'sonaris-wrapped-' + data.year + '-' + slides[index].type + '.png';
      preview(function () {
        return root.SonarisWrappedCard.renderStory(story, urlOf, logoUrl, icons);
      }, 'vertical', name);
    }

    // ---------- Resumen para compartir ----------

    function summary(page) {
      var Card = root.SonarisWrappedCard;
      var genre = data.genres && data.genres.items && data.genres.items[0];
      var numbers = {
        year: data.year,
        artists: (data.top_artists || []).slice(0, 5),
        songs: (data.top_tracks || []).slice(0, 5),
        minutes: Math.floor(data.listened_seconds / 60),
        genre: genre ? genre.name : ''
      };
      backdrop('artists', numbers.artists[0]);
      var sheet = rise(add(page, 'div', 'wx-summary'), 0);
      var head = add(sheet, 'div', 'wx-summary-head');
      var logo = add(head, 'img', 'wx-summary-logo');
      logo.alt = 'Sonaris';
      logo.src = logoUrl;
      add(head, 'p', 'wx-summary-brand', 'SONARIS KV · WRAPPED ' + data.year);
      gallery(sheet, 'artists', numbers.artists, 'is-lineup');
      var columns = add(sheet, 'div', 'wx-summary-columns');
      [['Top artistas', 'artists', numbers.artists], ['Top canciones', 'tracks', numbers.songs]]
        .forEach(function (column) {
          var half = add(columns, 'div', 'wx-summary-top');
          add(half, 'p', 'wx-summary-label', column[0]);
          var list = add(half, 'ol', '');
          column[2].forEach(function (item, position) {
            var row = add(list, 'li', '');
            add(row, 'b', '', String(position + 1));
            add(row, 'span', '', nameOf(column[1], item));
          });
        });
      var figures = add(sheet, 'div', 'wx-summary-columns');
      [['Minutos', number(numbers.minutes)], ['Género top', numbers.genre]].forEach(function (figure) {
        if (!figure[1]) return;
        var half = add(figures, 'div', 'wx-summary-figure');
        add(half, 'p', 'wx-summary-label', figure[0]);
        add(half, 'strong', '', figure[1]);
      });
      if (Card) {
        var shapes = add(page, 'div', 'wx-actions');
        [['vertical', 'Imagen vertical', 'is-main'], ['square', 'Imagen cuadrada', '']].forEach(function (choice) {
          action(shapes, choice[1], function () {
            preview(function () { return Card.render(numbers, urlOf, choice[0], logoUrl); }, choice[0],
              'sonaris-wrapped-' + data.year + (choice[0] === 'square' ? '-cuadrada' : '') + '.png');
          }, choice[2]);
        });
      }
      action(page, 'Ver otra vez', function () { go(0); }, 'is-quiet');
    }

    // ---------- Historias ----------

    // Una cifra enorme que, con muchos dígitos, encoge para caber.
    function giant(page, value) {
      var big = add(page, 'p', 'wx-giant');
      big.style.setProperty('--fit', Math.min(1, 3.8 / number(value).length).toFixed(2));
      return big;
    }

    var RENDERERS = {
      empty: function (page) {
        text(page, 'wx-title', 'Sin escuchas en ' + data.year);
        text(page, 'wx-artist', 'Cuando escuches música aparecerá aquí tu año.');
      },
      intro: function (page) {
        text(page, 'wx-kicker', 'Sonaris presenta', 0);
        var covers = data.top_tracks || [];
        gallery(page, 'tracks', covers.length >= 6 ? covers.slice(3, 6) : covers.slice(0, 3), 'is-sleeves');
        var hello = add(page, 'h2', 'wx-hello');
        add(hello, 'span', '', 'Hola,');
        var name = add(hello, 'b', '');
        Array.from(String(options.userName || 'melómano')).forEach(function (letter, position) {
          var piece = add(name, 'i', '', letter);
          piece.style.animationDelay = (0.35 + Math.min(position, 16) * 0.055) + 's';
        });
        name.style.setProperty('--fit', fit(options.userName || '', 7));
        add(name, 'i', '', '.');
        text(page, 'wx-welcome', 'Bienvenido al', 5);
        var year = text(page, 'wx-year', '', 6);
        add(year, 'span', '', 'WRAPPED ');
        year.appendChild(document.createTextNode(String(data.year)));
        equalizer(page, 24);
        var note = text(page, 'wx-artist', 'Ya hemos contado cada canción y cada minuto.\n¿Cómo crees que ha sonado tu año?', 9);
        refit = function () { shrinkToFit(page, note); };
        refit();
      },
      first: function (page, slide) {
        var song = slide.song;
        backdrop('tracks', song);
        var when = new Date(song.started_at);
        text(page, 'wx-kicker', 'Todo empezó con esta', 0);
        var date = rise(add(page, 'p', 'wx-date'), 1);
        add(date, 'strong', '', String(when.getDate()));
        add(date, 'span', '', when.toLocaleDateString('es-ES', { month: 'long' }) + ' · ' +
          when.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
        var disc = add(page, 'div', 'wx-record is-sliding');
        add(disc, 'span', 'wx-vinyl');
        disc.appendChild(picture('tracks', song));
        text(page, 'wx-title', song.title, 6);
        text(page, 'wx-artist', song.artist, 7);
        text(page, 'wx-hint', 'La primera canción de ' + data.year + ' que guardó Sonaris', 8);
        share({ kicker: 'Mi año empezó con esta', image: { kind: 'tracks', item: song }, title: song.title,
          subtitle: song.artist,
          note: when.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) });
      },
      minutes: function (page, slide) {
        backdrop('tracks', (data.top_tracks || [])[6] || data.first_listen);
        var minutes = Math.floor(slide.seconds / 60);
        text(page, 'wx-kicker', 'Has escuchado', 0);
        countUp(giant(page, minutes), minutes, 3200);
        text(page, 'wx-title is-medium', plural(minutes, 'minuto', 'minutos') + ' de música', 2);
        equalizer(page, 32).classList.add('is-tall');
        share({ kicker: 'He escuchado', hero: number(minutes),
          title: plural(minutes, 'minuto', 'minutos') + ' de música',
          pill: minutes < 60 ? '' : number(Math.floor(minutes / 60)) + ' h ' + (minutes % 60) + ' min' });
        if (minutes < 60) return;
        var total = rise(add(page, 'p', 'wx-pill'), 0);
        total.style.animationDelay = still ? '0s' : '3.2s';
        add(total, 'strong', '', number(Math.floor(minutes / 60)) + ' h ' + (minutes % 60) + ' min');
        if (minutes >= 1440) {
          add(total, 'span', '', ' · ' + (minutes / 1440).toFixed(1).replace('.', ',') + ' días sin parar');
        }
      },
      age: function (page, slide) {
        var age = slide.age;
        text(page, 'wx-kicker', 'Tu edad musical', 0);
        if (age.age === null) {
          text(page, 'wx-title', 'Aún no se puede saber', 1);
          text(page, 'wx-artist', age.pending_artists
            ? 'Sonaris está buscando los discos de ' + age.pending_artists +
              plural(age.pending_artists, ' artista', ' artistas') + '. Vuelve en unos minutos.'
            : 'Faltan fechas fiables en demasiadas de tus canciones, y Sonaris no se las inventa.', 2);
          return;
        }
        var dial = add(page, 'div', 'wx-dial');
        dial.style.setProperty('--turn', Math.min(1, age.age / 60));
        add(dial, 'span', 'wx-dial-ring');
        countUp(add(dial, 'strong', ''), age.age, 2600);
        add(dial, 'span', '', plural(age.age, 'año', 'años'));
        text(page, 'wx-artist', 'Escuchas como alguien de ' + age.age + plural(age.age, ' año', ' años') + '.', 3);
        var factors = add(page, 'div', 'wx-stats');
        [[age.release_year, 'tus canciones'], [age.debut_year, 'debut de tus artistas'],
          [age.latest_year, 'su último álbum']].forEach(function (factor, position) {
          if (!factor[0]) return;
          var tile = rise(add(factors, 'p', ''), 4 + position);
          add(tile, 'strong', '', String(factor[0]));
          add(tile, 'span', '', factor[1]);
        });
        var list = add(page, 'div', 'wx-careers');
        age.artists.slice(0, 3).forEach(function (artist, position) {
          var row = rise(add(list, 'p', ''), 7 + position);
          var portrait = picture('artists', artist, 'wx-portrait');
          portrait.setAttribute('aria-hidden', 'true');
          row.appendChild(portrait);
          add(row, 'strong', '', artist.name);
          add(row, 'span', '', 'empezó en ' + artist.debut +
            (artist.latest ? ' · último álbum en ' + artist.latest : ''));
        });
        text(page, 'wx-hint', 'Ponderado por escuchas · calculado con el ' + Math.round(age.coverage * 100) +
          ' % de ellas · fechas según MusicBrainz y tu biblioteca', 10);
        share({ kicker: 'Mi edad musical', hero: String(age.age), title: plural(age.age, 'año', 'años'),
          subtitle: 'Según mis canciones, cuándo empezaron mis artistas y su último álbum',
          rows: age.artists.slice(0, 3).map(function (artist) {
            return { name: artist.name, detail: 'desde ' + artist.debut };
          }) });
      },
      genres: function (page, slide) {
        var genres = slide.genres;
        backdrop('tracks', (data.top_tracks || [])[7]);
        text(page, 'wx-kicker', 'Has viajado por', 0);
        countUp(giant(page, genres.count), genres.count, 2200);
        text(page, 'wx-title is-medium', plural(genres.count, 'género distinto', 'géneros distintos'), 2);
        var cloud = add(page, 'div', 'wx-cloud');
        share({ kicker: 'He viajado por', hero: number(genres.count),
          title: plural(genres.count, 'género distinto', 'géneros distintos'),
          chips: genres.items.slice(0, 10).map(function (genre) { return genre.name; }) });
        var most = genres.items[0].listen_count;
        genres.items.slice(0, 14).forEach(function (genre, position) {
          var tag = rise(add(cloud, 'span', 'is-' + (position % 4), genre.name), 3 + position * 0.7);
          tag.style.fontSize = 'calc(var(--u) * ' + (3.4 + 5 * genre.listen_count / most).toFixed(2) + ')';
        });
        if (genres.coverage < 0.995) {
          text(page, 'wx-hint', 'Según el ' + Math.round(genres.coverage * 100) +
            ' % de tus escuchas, las que tienen género en tu biblioteca', 12);
        }
      },
      status: statusStory,
      songs: function (page, slide) {
        text(page, 'wx-kicker', 'Por tus oídos han pasado', 0);
        countUp(giant(page, slide.tracks), slide.tracks, 2800);
        text(page, 'wx-title is-medium', plural(slide.tracks, 'canción distinta', 'canciones distintas'), 2);
        var selection = (data.top_tracks || []).slice(0, 15);
        // Mezclar las columnas visualmente sin cambiar el orden del ranking.
        var wall = selection.filter(function (_, i) { return i % 2; }).concat(
          selection.filter(function (_, i) { return !(i % 2); }));
        gallery(page, 'tracks', wall, 'is-wall');
        share({ kicker: 'Por mis oídos han pasado', hero: number(slide.tracks),
          title: plural(slide.tracks, 'canción distinta', 'canciones distintas'),
          pill: number(slide.plays) + plural(slide.plays, ' reproducción', ' reproducciones') });
        text(page, 'wx-pill', 'Y ' + number(slide.plays) + plural(slide.plays, ' reproducción', ' reproducciones') +
          ' en total', 6);
      },
      third: third,
      second: second,
      winner: winner,
      topsongs: function (page, slide) {
        backdrop('tracks', slide.items[0]);
        text(page, 'wx-kicker', 'La banda sonora de ' + data.year, 0);
        add(page, 'h2', 'wx-title is-medium', 'Tus canciones');
        rows(page, 'tracks', slide.items.slice(0, 5), false);
        share({ kicker: 'La banda sonora de mi ' + data.year, title: 'Mis canciones',
          rows: rankedRows('tracks', slide.items) });
        if (slide.items.length > 5) {
          action(page, 'Ver Top ' + slide.items.length, function () {
            showList('Tu Top ' + slide.items.length, 'tracks', slide.items);
          });
        }
      },
      playlist: playlist,
      crate: crate,
      topalbums: function (page, slide) {
        backdrop('albums', slide.items[0]);
        text(page, 'wx-kicker', 'Discos que se quedaron contigo', 0);
        add(page, 'h2', 'wx-title is-medium', 'Tus álbumes');
        var shelf = add(page, 'div', 'wx-shelf');
        slide.items.slice(0, 5).forEach(function (album, position) {
          var item = rise(add(shelf, 'div', 'wx-shelf-item is-' + position), position + 1);
          item.appendChild(picture('albums', album));
          add(item, 'span', 'wx-rank', String(position + 1));
          var copy = add(item, 'span', 'wx-row-copy');
          add(copy, 'strong', '', album.name);
          add(copy, 'span', '', album.artist);
        });
        if (slide.items.length > 5) {
          action(page, 'Ver Top ' + slide.items.length, function () {
            showList('Tus ' + slide.items.length + ' álbumes', 'albums', slide.items);
          });
        }
        share({ kicker: 'Discos que se quedaron conmigo', title: 'Mis álbumes',
          rows: rankedRows('albums', slide.items) });
        playLookup(options.albumSong, slide.items[0]);
      },
      artists: artistsStory,
      farewell: function (page) {
        if (data.top_artists && data.top_artists.length) {
          gallery(page, 'artists', data.top_artists.slice(0, 5), 'is-portraits');
        } else {
          var rings = add(page, 'div', 'wx-rings');
          rings.setAttribute('aria-hidden', 'true');
          for (var ring = 0; ring < 4; ring += 1) add(rings, 'span', '').style.animationDelay = (ring * 0.7) + 's';
        }
        text(page, 'wx-title', 'Gracias por sonar con nosotros', 1);
        text(page, 'wx-artist', (options.userName ? options.userName + ', cada' : 'Cada') +
          ' canción que pusiste dejó aquí un poco de tu año.', 5);
        text(page, 'wx-artist', 'Nos vemos en la próxima canción.', 10);
        equalizer(page, 24).classList.add('is-calm');
        text(page, 'wx-year is-small', 'SONARIS', 13);
      },
      summary: summary
    };

    var DURATIONS = { intro: 9, first: 10, minutes: 11, age: 15, genres: 12, status: 14, songs: 9, third: 13,
      second: 13, winner: 18, farewell: 11 };

    function render() {
      var slide = slides[index];
      timers.forEach(function (timer) { root.clearInterval(timer); });
      timers = [];
      panel = false;
      share(null);
      clearEffects();
      stage.textContent = '';
      stage.className = 'wx-stage';
      frame.className = 'wx-frame';
      frame.style.removeProperty('--c1');
      frame.setAttribute('data-story', slide.type);
      duration = still ? 0 : (DURATIONS[slide.type] || 0) * 1000;
      var page = add(stage, 'div', 'wx-page is-' + slide.type);
      if (slide.type !== 'winner' && slide.type !== 'third' && slide.type !== 'second') {
        if (tracks[index] !== null) play(tracks[index]);
      } else play('');
      if (!still) add(stage, 'div', 'wx-wipe').setAttribute('aria-hidden', 'true');
      RENDERERS[slide.type](page, slide);
    }

    function go(target) {
      panel = false;
      refit = null;
      index = Math.max(0, Math.min(slides.length - 1, target));
      elapsed = 0;
      var manual = still || !DURATIONS[slides[index].type];
      edition.textContent = ' WRAPPED ' + data.year + ' · ' + (index + 1) + '/' + slides.length;
      fills.forEach(function (fill, position) {
        segments[position].className = position === index ? 'wx-bar is-current' : 'wx-bar';
        fill.style.transform = position < index || (position === index && manual) ? 'scaleX(1)' : 'scaleX(0)';
      });
      render();
    }

    function next() {
      if (index < slides.length - 1) go(index + 1);
    }

    var tick = root.setInterval(function () {
      if (audio && asleep() && !audio.paused) audio.pause();
      if (held || panel || !duration || index >= slides.length - 1 || document.hidden) return;
      elapsed += 100;
      fills[index].style.transform = 'scaleX(' + Math.min(1, elapsed / duration) + ')';
      if (elapsed >= duration) go(index + 1);
    }, 100);

    // Como en las historias: tocar avanza o retrocede; mantener pulsado, pausa.
    var press = null;
    var wasHeld = false;
    stage.addEventListener('pointerdown', function (event) {
      if (panel || event.target.closest('button, [data-hold], .wx-scroll, canvas')) return;
      wasHeld = held;
      press = { at: Date.now(), x: event.clientX };
      setHeld(true);
    });
    function release(event) {
      if (!press) return;
      var quick = Date.now() - press.at < HOLD_MS;
      var area = stage.getBoundingClientRect();
      var backwards = press.x - area.left < area.width * 0.3;
      press = null;
      setHeld(wasHeld);
      if (quick && event.type === 'pointerup') {
        if (backwards) go(index - 1);
        else next();
      }
    }
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);

    function onKey(event) {
      // El resto de la aplicación no debe reaccionar mientras está abierto.
      event.stopPropagation();
      var onButton = event.target.closest && event.target.closest('button');
      if (event.key === 'Escape') {
        if (stage.querySelector('.wx-sheet')) closeSheet();
        else if (panel) closePanel();
        else close();
      } else if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') go(index - 1);
      else if (event.key === ' ' && !onButton) setHeld(!held);
      else return;
      event.preventDefault();
    }
    root.addEventListener('keydown', onKey, true);

    function close() {
      if (closed) return;
      closed = true;
      root.clearInterval(tick);
      timers.forEach(function (timer) { root.clearInterval(timer); });
      root.removeEventListener('keydown', onKey, true);
      root.removeEventListener('resize', measure);
      root.removeEventListener('pointerup', release);
      root.removeEventListener('pointercancel', release);
      if (audio) {
        audio.ontimeupdate = null;
        audio.onloadedmetadata = null;
        audio.onended = null;
        audio.pause();
        audio.removeAttribute('src');
      }
      overlay.remove();
      if (shell) shell.removeAttribute('inert');
      // Si el temporizador venció durante las historias, la música no vuelve.
      if (typeof resumePlayer === 'function' && !asleep()) resumePlayer();
      if (opener && opener.focus) opener.focus();
      if (options.onClose) options.onClose();
    }

    go(0);
    closeButton.focus();
    return { close: close };
  }

  root.SonarisWrappedStories = { open: open, savePlaylist: savePlaylist, buildSlides: buildSlides, soundtrack: soundtrack, reason: reason,
    states: CHEST_STATES };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedStories;
})(typeof globalThis !== 'undefined' ? globalThis : this);
