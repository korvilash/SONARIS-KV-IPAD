// Las imágenes para compartir: el resumen del año (vertical 1080×1920 o cuadrado
// 1080×1080) y una vertical por cada historia.
(function (root) {
  'use strict';

  var FONT = '"Arial Black", "Roboto", Arial, sans-serif';
  var SIZES = { vertical: [1080, 1920], square: [1080, 1080] };
  var theme = root.SonarisWrappedTheme || require('./wrapped-theme.js');

  function accent(year) { return 'rgb(' + theme(year).accent + ')'; }
  var SOFT = '#fff3dc';

  function number(value) {
    return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  // Solo se dibujan portadas que el servidor permite leer (CORS); si no, se omiten.
  function loadImage(url) {
    return new Promise(function (resolve) {
      if (!url) return resolve(null);
      function attempt(source, retry) {
        var image = new root.Image();
        image.crossOrigin = 'anonymous';
        image.onload = function () { resolve(image); };
        image.onerror = function () {
          // Safari puede devolver de caché la copia sin permiso de lectura: se pide otra.
          if (retry && /^https?:/.test(source)) attempt(source + (source.indexOf('?') < 0 ? '?' : '&') + 'wx=1', false);
          else resolve(null);
        };
        image.src = source;
      }
      attempt(String(url), true);
    });
  }

  function fit(context, text, width) {
    var value = String(text);
    if (context.measureText(value).width <= width) return value;
    while (value.length > 1 && context.measureText(value + '…').width > width) value = value.slice(0, -1);
    return value + '…';
  }

  function write(context, text, x, y, size, color, width, align) {
    // Un nombre largo se encoge antes de cortarse.
    var points = size + 1;
    do {
      points -= 1;
      context.font = '900 ' + points + 'px ' + FONT;
    } while (points > size * 0.7 && context.measureText(String(text)).width > width);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(fit(context, text, width), x, y);
  }

  // Reparte un texto largo en líneas; la última se recorta si no cabe.
  function wrap(context, text, size, width, most) {
    context.font = '900 ' + size + 'px ' + FONT;
    var words = String(text).split(/\s+/);
    var lines = [];
    var line = '';
    words.forEach(function (word) {
      var next = line ? line + ' ' + word : word;
      if (!line || context.measureText(next).width <= width) line = next;
      else {
        lines.push(line);
        line = word;
      }
    });
    if (line) lines.push(line);
    if (lines.length > most) lines = lines.slice(0, most - 1).concat(lines.slice(most - 1).join(' '));
    return lines;
  }

  function box(context, x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
  }

  // La imagen llena el hueco sin deformarse.
  function photo(context, image, x, y, width, height) {
    var scale = Math.max(width / image.width, height / image.height);
    var wide = width / scale;
    var tall = height / scale;
    context.drawImage(image, (image.width - wide) / 2, (image.height - tall) / 2, wide, tall, x, y, width, height);
  }

  function cover(context, image, x, y, size, round) {
    context.save();
    if (round) {
      context.beginPath();
      context.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    } else box(context, x, y, size, size, size * 0.06);
    context.fillStyle = image ? 'rgba(255,255,255,0.12)' : '#31274e';
    context.fill();
    if (!image) write(context, '♫', x + size / 2, y + size * 0.68, size * 0.53, '#fff', size * 0.8, 'center');
    if (image) {
      context.clip();
      photo(context, image, x, y, size, size);
    }
    context.restore();
  }

  // La tinta y las ondas de la edición en ambos formatos de exportación.
  function background(context, width, height, year) {
    var palette = theme(year);
    context.fillStyle = palette.bottom;
    context.fillRect(0, 0, width, height);
    [[0, height * 0.3, palette.primary], [width, height * 0.75, palette.secondary]].forEach(function (spot) {
      var wash = context.createRadialGradient(spot[0], spot[1], 0, spot[0], spot[1], width);
      wash.addColorStop(0, 'rgba(' + spot[2] + ',.43)');
      wash.addColorStop(1, 'rgba(' + spot[2] + ',0)');
      context.fillStyle = wash;
      context.fillRect(0, 0, width, height);
    });
    [0, 1].forEach(function (corner) {
      for (var i = 0; i < 5; i += 1) {
        context.beginPath();
        context.lineWidth = i === 1 ? 36 : 8;
        context.strokeStyle = 'rgba(' + (corner ? palette.accent : palette.primary) + ',.23)';
        context.arc(corner ? -90 : width + 90, corner ? height + 140 : -190, 305 + i * 48, 0, Math.PI * 2);
        context.stroke();
      }
    });
  }

  function brand(context, logo, year, x, y) {
    var ink = accent(year);
    if (logo) cover(context, logo, x, y, 72, false);
    write(context, 'SONARIS', x + (logo ? 90 : 0), y + 54, 51, '#fff', 395);
    write(context, 'WRAPPED ' + year, 1080 - x, y + 54, 46, ink, 460, 'right');
    context.fillStyle = ink;
    context.fillRect(x, y + 100, 1080 - 2 * x, 4);
  }


  // ---------- El resumen del año ----------

  // `numbers`: { year, artists: [], songs: [], minutes, genre }.
  function entries(numbers) {
    return (numbers.artists || []).slice(0, 5).map(function (item, position) {
      return { kind: 'artists', item: item, rank: position + 1, name: item.name, detail: '' };
    }).concat((numbers.songs || []).slice(0, 5).map(function (item, position) {
      return { kind: 'tracks', item: item, rank: position + 1, name: item.title, detail: item.artist || '' };
    }));
  }

  function chart(context, title, list, images, x, y, width, row, thumbs, year) {
    context.fillStyle = 'rgba(9,6,20,.78)';
    box(context, x - 16, y - 55, width + 32, 5 * row + 98, 18);
    context.fill();
    write(context, title, x, y, 34, accent(year), width);
    list.forEach(function (entry, position) {
      var top = y + 30 + position * row;
      var side = row - 18;
      var left = x;
      write(context, String(entry.rank), left, top + side * 0.66, thumbs ? 46 : 36, accent(year), 60);
      left += thumbs ? 62 : 48;
      if (thumbs || images[position]) {
        var thumb = thumbs ? side : 64;
        cover(context, images[position], left, top + (side - thumb) / 2, thumb, entry.kind === 'artists');
        left += thumb + (thumbs ? 26 : 14);
      }
      var room = x + width - left;
      write(context, entry.name, left, top + side * (entry.detail ? 0.46 : 0.66), thumbs ? 42 : 34, '#fff', room);
      if (entry.detail) write(context, entry.detail, left, top + side * 0.86, thumbs ? 28 : 24, SOFT, room);
    });
  }

  function figure(context, year, value, label, x, y, size, width) {
    write(context, label, x, y, 34, accent(year), width);
    write(context, value, x, y + size * 1.06, size, '#ffffff', width);
  }

  function paint(canvas, numbers, images, shape, logo) {
    var size = SIZES[shape] || SIZES.vertical;
    var square = shape === 'square';
    canvas.width = size[0];
    canvas.height = size[1];
    var context = canvas.getContext('2d');
    background(context, size[0], size[1], numbers.year);
    var list = entries(numbers);
    var artists = list.filter(function (entry) { return entry.kind === 'artists'; });
    var songs = list.filter(function (entry) { return entry.kind === 'tracks'; });
    var songImages = images.slice(artists.length);
    brand(context, logo, numbers.year, 70, 60);
    if (square) {
      chart(context, 'TOP ARTISTAS', artists, images, 70, 290, 440, 108, false, numbers.year);
      chart(context, 'TOP CANCIONES', songs, songImages, 570, 290, 440, 108, false, numbers.year);
    } else {
      chart(context, 'TOP ARTISTAS', artists, images, 70, 300, 940, 108, true, numbers.year);
      chart(context, 'TOP CANCIONES', songs, songImages, 70, 950, 940, 108, true, numbers.year);
    }
    var base = square ? 920 : 1660;
    var big = square ? 90 : 130;
    figure(context, numbers.year, number(numbers.minutes), 'MINUTOS ESCUCHADOS', 70, base, big, 440);
    if (numbers.genre) figure(context, numbers.year, numbers.genre, 'GÉNERO TOP', 570, base, square ? 64 : 84, 440);
  }

  function resolveImages(list, urlOf) {
    return Promise.all(list.map(function (entry) {
      if (!entry || !entry.item) return null;
      return Promise.resolve(urlOf(entry.kind, entry.item)).then(loadImage, function () { return null; });
    }));
  }

  // `urlOf(tipo, puesto)` devuelve la dirección de la portada o nada.
  function render(numbers, urlOf, shape, logoUrl) {
    return Promise.all([resolveImages(entries(numbers), urlOf), loadImage(logoUrl)]).then(function (loaded) {
      var canvas = root.document.createElement('canvas');
      paint(canvas, numbers, loaded[0], shape, loaded[1]);
      return canvas;
    });
  }

  // ---------- Una historia ----------

  // `spec`: { year, kicker, rank, hero, title, subtitle, pill, note, image: {kind, item},
  //   covers: [{kind, item}], rows: [{rank, name, detail, kind, item}], chips: [], ranking, icon, card: {item, rank} }
  function wanted(spec) {
    var list = [spec.image || null, spec.card ? { kind: 'artists', item: spec.card.item } : null];
    return list.concat(spec.covers || [], spec.rows || [], (spec.cards || []).map(function (card) {
      return { kind: 'artists', item: card.item };
    }));
  }

  function artistCard(context, card, image, left, top, size, year) {
    var ink = accent(year);
    context.save();
    context.translate(left, top);
    context.scale(size / 700, size / 700);
    box(context, 0, 0, 700, 1000, 24);
    context.clip();
    context.fillStyle = theme(year).top;
    context.fillRect(0, 0, 700, 1000);
    if (image) photo(context, image, 0, 0, 700, 1000);
    else write(context, '♫', 350, 560, 280, ink, 580, 'center');
    var shade = context.createLinearGradient(0, 440, 0, 1000);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(0.65, 'rgba(0,0,0,.78)');
    shade.addColorStop(1, '#090712');
    context.fillStyle = shade;
    context.fillRect(0, 440, 700, 560);
    context.fillStyle = ink;
    context.fillRect(0, 0, 182, 136);
    write(context, '#' + card.rank, 91, 100, 92, '#100b18', 158, 'center');
    wrap(context, card.item.name, 86, 630, 3).forEach(function (line, i, lines) {
      write(context, line, 35, 941 - (lines.length - 1 - i) * 92, 86, '#fff', 630);
    });
    context.fillStyle = ink;
    context.fillRect(35, 965, 136, 8);
    context.restore();
  }


  function rankingTitle(spec) {
    var count = spec.rows.length;
    var category = spec.ranking === 'albums' ? 'Álbum' : 'Canción';
    if (count > 1) category = spec.ranking === 'albums' ? 'Álbumes' : 'Canciones';
    return 'Mi TOP ' + count + ' ' + category;
  }

  // Un único titular. El número se ajusta a las listas cortas.
  function ranking(context, spec, images) {
    var ink = accent(spec.year);
    var count = spec.rows.length;
    var top = 220 + (5 - count) * 94;
    write(context, rankingTitle(spec), 66, top + 132, 144, '#fff', 948);
    spec.rows.forEach(function (row, i) {
      var y = top + 213 + i * 283;
      context.fillStyle = i ? 'rgba(9,6,20,.78)' : ink;
      box(context, 64, y, 952, 257, 20);
      context.fill();
      var color = i ? '#fff' : '#100b18';
      cover(context, images[2 + i], 85, y + 21, 215, false);
      write(context, '#' + row.rank, 334, y + 67, 48, i ? ink : color, 156);
      // Si falla la captura del visor, reservar hasta cuatro líneas para el título.
      var size = 58;
      var lines = wrap(context, row.name, size, 652, 4);
      while (size > 30 && lines.length * (size + 2) > 116) {
        size -= 4;
        lines = wrap(context, row.name, size, 652, 4);
      }
      var gap = Math.min(size + 2, 116 / lines.length);
      lines.forEach(function (line, index) {
        var baseline = 132 + size * .32 + (index - (lines.length - 1) / 2) * gap;
        write(context, line, 334, y + baseline, lines.length === 1 ? 65 : size, color, 652);
      });
      if (row.detail) write(context, row.detail, 334, y + 224, 40, color, 652);
    });
  }


  // Cada pieza dice cuánto ocupa y cómo se dibuja; juntas se centran en la hoja.
  function pieces(context, spec, images, icon) {
    var found = [];
    var middle = 540;
    function piece(height, draw) { found.push({ height: height, draw: draw }); }
    function paragraph(text, size, color, most, gap) {
      var lines = wrap(context, text, size, 940, most);
      piece(lines.length * size * 1.18 + gap, function (y) {
        lines.forEach(function (line, position) {
          write(context, line, middle, y + size + position * size * 1.18, size, color, 940, 'center');
        });
      });
    }
    var single = images[0];
    var rest = images.slice(2);
    if (spec.kicker) paragraph(spec.kicker, 72, SOFT, 3, 64);
    if (icon) {
      piece(470, function (y) {
        var colors = spec.colors || ['#7c5cff', '#241552'];
        var ring = context.createLinearGradient(middle - 210, y, middle + 210, y + 420);
        ring.addColorStop(0, '#ffe9a3');
        ring.addColorStop(0.5, colors[0]);
        ring.addColorStop(1, '#ffd666');
        context.beginPath();
        context.arc(middle, y + 210, 210, 0, Math.PI * 2);
        context.fillStyle = ring;
        context.fill();
        var disc = context.createRadialGradient(middle - 60, y + 140, 0, middle, y + 210, 190);
        disc.addColorStop(0, colors[0]);
        disc.addColorStop(1, colors[1]);
        context.beginPath();
        context.arc(middle, y + 210, 182, 0, Math.PI * 2);
        context.fillStyle = disc;
        context.fill();
        context.drawImage(icon, middle - 150, y + 60, 300, 300);
      });
    }
    if (spec.image) piece(850, function (y) { cover(context, single, middle - 400, y, 800, false); });
    if (spec.card) piece(1240, function (y) { artistCard(context, spec.card, images[1], 120, y, 840, spec.year); });
    if (spec.cards) {
      // La número uno arriba y en grande; las otras, de dos en dos.
      var first = 2 + (spec.covers || []).length + (spec.rows || []).length;
      var rows = Math.ceil((spec.cards.length - 1) / 2);
      piece(620 + rows * 400, function (y) {
        spec.cards.forEach(function (card, position) {
          var image = images[first + position];
          if (!position) return artistCard(context, card, image, middle - 200, y + 10, 400, spec.year);
          var alone = position % 2 === 1 && position === spec.cards.length - 1;
          var x = alone ? middle - 130 : middle - 285 + ((position - 1) % 2) * 310;
          artistCard(context, card, image, x, y + 610 + Math.floor((position - 1) / 2) * 400, 260, spec.year);
        });
      });
    }
    if (spec.covers) {
      piece(440, function (y) {
        var count = spec.covers.length;
        var side = 385;
        var step = count > 1 ? Math.min(side, (940 - side) / (count - 1)) : 0;
        var left = middle - (side + step * (count - 1)) / 2;
        for (var position = count - 1; position >= 0; position -= 1) {
          cover(context, rest[position], left + position * step, y + 20, side, false);
        }
      });
    }
    if (spec.rank) {
      piece(118, function (y) {
        context.fillStyle = accent(spec.year);
        context.fillRect(438, y, 204, 100);
        write(context, spec.rank, middle, y + 77, 78, '#100b18', 188, 'center');
      });
    }
    if (spec.hero) {
      // La onda enmarca la cifra sin taparla ni depender de las portadas.
      piece(590, function (y) {
        var ink = accent(spec.year);
        for (var bar = 0; bar < 47; bar += 1) {
          var wave = 0.5 + 0.5 * Math.cos(bar * 0.51);
          var height = 18 + wave * (48 + 48 * Math.sin(bar * 0.83));
          context.fillStyle = bar % 5 === 0 ? SOFT : ink;
          box(context, 74 + bar * 20, y + 78 - height / 2, 12, height, 6);
          context.fill();
        }
        write(context, spec.hero, middle, y + 476, 396, ink, 950, 'center');
      });
    }
    if (spec.title) paragraph(spec.title, 94, '#ffffff', 3, 16);
    if (spec.subtitle) paragraph(spec.subtitle, 52, SOFT, 4, 24);
    if (spec.pill) {
      piece(130, function (y) {
        context.font = '900 46px ' + FONT;
        var width = Math.min(940, context.measureText(spec.pill).width + 110);
        box(context, middle - width / 2, y + 10, width, 100, 50);
        context.fillStyle = accent(spec.year);
        context.fill();
        write(context, spec.pill, middle, y + 76, 46, '#120b1c', width - 60, 'center');
      });
    }
    if (spec.rows) {
      var offset = (spec.covers || []).length;
      spec.rows.forEach(function (row, position) {
        piece(158, function (y) {
          var left = 70;
          if (row.rank) {
            write(context, String(row.rank), left, y + 80, 52, accent(spec.year), 70);
            left += 80;
          }
          if (row.item) {
            cover(context, rest[offset + position], left, y + 2, 128, row.kind === 'artists');
            left += 158;
          }
          write(context, row.name, left, y + (row.detail ? 58 : 80), 46, '#ffffff', 1010 - left);
          if (row.detail) write(context, row.detail, left, y + 111, 36, SOFT, 1010 - left);
        });
      });
    }
    if (spec.chips) {
      context.font = '900 46px ' + FONT;
      var lines = [{ width: 0, chips: [] }];
      spec.chips.forEach(function (chip) {
        var width = Math.min(940, context.measureText(chip).width + 70);
        var line = lines[lines.length - 1];
        if (line.chips.length && line.width + width + 20 > 940) lines.push(line = { width: 0, chips: [] });
        line.width += width + (line.chips.length ? 20 : 0);
        line.chips.push({ text: chip, width: width });
      });
      piece(lines.length * 110 + 20, function (y) {
        lines.forEach(function (line, row) {
          var left = middle - line.width / 2;
          line.chips.forEach(function (chip, position) {
            box(context, left, y + 20 + row * 110, chip.width, 90, 45);
            context.fillStyle = (position + row) % 2 ? 'rgba(255,255,255,0.16)' : '#ffffff';
            context.fill();
            write(context, chip.text, left + chip.width / 2, y + 80 + row * 110, 46,
              (position + row) % 2 ? '#ffffff' : '#120b1c', chip.width - 40, 'center');
            left += chip.width + 20;
          });
        });
      });
    }
    if (spec.note) paragraph(spec.note, 42, SOFT, 3, 0);
    return found;
  }

  function paintStory(canvas, spec, images, logo, icon) {
    canvas.width = SIZES.vertical[0];
    canvas.height = SIZES.vertical[1];
    var context = canvas.getContext('2d');
    background(context, 1080, 1920, spec.year);
    brand(context, logo, spec.year, 70, 60);
    if (spec.ranking && spec.rows && spec.rows.length) {
      ranking(context, spec, images);
      return;
    }
    var list = pieces(context, spec, images, icon);
    var total = list.reduce(function (sum, piece) { return sum + piece.height; }, 0);
    var top = 220;
    var room = 1920 - top - 60;
    // Si no cabe, todo encoge a la vez.
    var scale = Math.min(1, room / total);
    context.save();
    context.translate(540 * (1 - scale), top + (room - total * scale) / 2);
    context.scale(scale, scale);
    var y = 0;
    list.forEach(function (piece) {
      piece.draw(y);
      y += piece.height;
    });
    context.restore();
  }

  function renderStory(spec, urlOf, logoUrl, iconUrl) {
    return Promise.all([resolveImages(wanted(spec), urlOf), loadImage(logoUrl), loadImage(iconUrl)])
      .then(function (loaded) {
        var canvas = root.document.createElement('canvas');
        paintStory(canvas, spec, loaded[0], loaded[1], loaded[2]);
        return canvas;
      });
  }

  // La lámina utiliza la misma historia y la misma hoja de estilos que el visor.
  // El navegador dibuja el HTML a resolución de impresión dentro de un SVG local.
  function storySheet() {
    var link = document.querySelector('link[href*="wrapped-show.css"]');
    if (!link || !link.sheet) throw new Error('Estilos del Wrapped no disponibles');
    var sheet = link.sheet;
    return Array.prototype.map.call(sheet.cssRules, function (rule) {
      // La lámina tiene tamaño fijo, independiente de la ventana y su orientación.
      return rule.type === 1 ? rule.cssText : '';
    }).join('\n');
  }

  // Solo se incrustan píxeles. Nunca se serializan enlaces de portadas del servidor.
  function embeddedCover(url, logo) {
    return loadImage(url).then(function (image) {
      if (!image || !image.width || !image.height) return '';
      var tile = document.createElement('canvas');
      var scale = Math.min(1, 1080 / Math.max(image.width, image.height));
      tile.width = Math.max(1, Math.round(image.width * scale));
      tile.height = Math.max(1, Math.round(image.height * scale));
      tile.getContext('2d').drawImage(image, 0, 0, tile.width, tile.height);
      return logo ? tile.toDataURL('image/png') : tile.toDataURL('image/jpeg', 0.94);
    }).catch(function () { return ''; });
  }

  function printStory(viewer, shape, spec) {
    var square = shape === 'square';
    var height = square ? 378 : 672;
    var type = viewer.querySelector('.wx-frame').getAttribute('data-story');
    var omit = '.wx-bars,.wx-volume,.wx-sheet,.wx-actions,button,.wx-wipe,.wx-flash,.wx-confetti,.wx-rays,.wx-card-shine,' +
      '.is-first .wx-hint,.is-age .wx-hint,.is-genres .wx-hint,.is-artists .wx-hint,.is-crate .wx-hint,.wx-card.is-back';
    // Dejar visible el fondo anual sin quitar las portadas del contenido.
    if (type === 'first' || type === 'minutes' || type === 'topsongs' || type === 'topalbums') {
      omit += ',.wx-photo';
    }
    var cache = Object.create(null);
    var pending = [];

    function placeImage(address, className) {
      var image = document.createElement('img');
      image.className = className || '';
      var pixels = Promise.resolve(address).then(function (url) {
        if (!url) return '';
        if (!cache[url]) cache[url] = embeddedCover(url, !!className);
        return cache[url];
      });
      pending.push(pixels.then(function (data) {
        if (data) image.src = data;
        else image.remove();
      }));
      return image;
    }

    function copy(source) {
      if (source.nodeType === 3) return document.createTextNode(source.data);
      if (source.nodeType !== 1 || source.matches(omit)) return null;
      if (source.tagName === 'IMG') return placeImage(source.src, source.className);
      var target = source.cloneNode(false);
      Array.prototype.forEach.call(source.childNodes, function (child) {
        if (source.wrappedCover && child.tagName === 'IMG') return;
        var item = copy(child);
        if (item) target.appendChild(item);
      });
      if (source.wrappedCover) target.appendChild(placeImage(source.wrappedCover));
      return target;
    }

    var poster = copy(viewer);
    poster.className = 'wx is-still';
    var page = poster.querySelector('.wx-page');
    page.style.removeProperty('--u');
    // Solo en la copia y en textos de Sonaris, nunca en los metadatos de la biblioteca.
    var heading = page.querySelector('.wx-kicker');
    if (heading && spec.kicker) heading.textContent = spec.kicker;
    function personalize(selector, pattern, replacement) {
      Array.prototype.forEach.call(page.querySelectorAll(selector), function (label) {
        label.textContent = label.textContent.replace(pattern, replacement);
      });
    }
    if (type === 'age') {
      personalize('.wx-artist', /^Escuchas /, 'Escucho ');
      personalize('.wx-stats span', /\btus /, 'mis ');
    }
    var brand = poster.querySelector('.wx-brand em');
    brand.textContent = 'WRAPPED ' + spec.year;
    if (type === 'summary') poster.querySelector('.wx-top').remove();
    var counter = page.querySelector('.wx-giant, .wx-dial strong');
    if (counter && spec.hero != null) counter.textContent = spec.hero;
    if (spec.ranking) {
      page.querySelector('.wx-kicker').remove();
      page.querySelector('.wx-title').textContent = rankingTitle(spec);
      // Reordenar solo la copia. El visor conserva la estantería de álbumes.
      if (spec.ranking === 'albums') {
        var shelf = page.querySelector('.wx-shelf');
        var list = document.createElement('ol');
        list.className = 'wx-list wx-album-list';
        Array.prototype.forEach.call(shelf.children, function (album) {
          var row = document.createElement('li');
          row.className = 'wx-row';
          row.appendChild(album.querySelector('.wx-rank'));
          var sleeve = document.createElement('span');
          sleeve.className = 'wx-sleeve-mini';
          sleeve.appendChild(album.querySelector('.wx-art'));
          row.appendChild(sleeve);
          row.appendChild(album.querySelector('.wx-row-copy'));
          list.appendChild(row);
        });
        shelf.parentNode.replaceChild(list, shelf);
        page.classList.replace('is-topalbums', 'is-topsongs');
      }
    }
    var styles = document.createElement('style');
    styles.textContent = storySheet() +
      '.wx{position:relative;width:378px;height:' + height + 'px;color:white;text-align:left;}' +
      '.wx .wx-frame{padding:0;width:100%;height:100%;border-radius:0;}' +
      '.wx .wx-brand{display:flex;align-items:center;justify-content:space-between;width:100%;}' +
      '.wx .wx-top{padding:16px 0 12px}.wx .wx-brand em{color:rgb(var(--accent-wx));}' +
      '.wx .wx-page{overflow:hidden;justify-content:center}.wx .wx-page ol{margin:0;}' +
      '.wx .is-topsongs .wx-row-copy strong,.wx .is-topsongs .wx-row-copy span{' +
      'white-space:normal;overflow-wrap:anywhere;line-height:1.12}' +
      '.wx .is-topsongs .wx-row-copy strong{font-size:calc(var(--u) * 4.4)}' +
      '.wx .is-topsongs .wx-row-copy span{font-size:calc(var(--u) * 3.5)}' +
      '.wx .wx-page.is-summary{padding:10px}.wx .wx-card-holder{transform:none!important}';
    if (spec.ranking === 'albums') {
      styles.textContent +=
        '.wx .wx-page .wx-album-list{background:#1b102aea;color:var(--paper);border:1px solid #ffffff47;border-radius:12px;overflow:hidden}' +
        '.wx .wx-album-list .wx-row{padding:calc(var(--u)*2.1) calc(var(--u)*2.6);border-bottom:1px solid #ffffff30;gap:calc(var(--u)*2.3)}' +
        '.wx .wx-album-list .wx-row:last-child{border-bottom:0}' +
        '.wx .wx-album-list .wx-row:first-child{background:linear-gradient(115deg,#ffffff22,#ffffff08);border-bottom:2px solid rgb(var(--accent-wx))}' +
        '.wx .wx-album-list .wx-rank{color:rgb(var(--accent-wx));min-width:calc(var(--u)*6)}' +
        '.wx .wx-album-list .wx-row-copy span{color:#e2cfe7;margin-top:3px}' +
        '.wx .wx-album-list .wx-row:first-child .wx-row-copy strong{font:italic 700 calc(var(--u)*6)/1.05 var(--serif)}' +
        '.wx .wx-album-list .wx-row:first-child .wx-rank{font-size:calc(var(--u)*8)}' +
        '.wx .wx-album-list .wx-row:first-child{--disc:calc(var(--u)*23)}' +
        '.wx .wx-album-list .wx-row{--disc:calc(var(--u)*15)}' +
        '.wx .wx-album-list .wx-sleeve-mini{position:relative;width:var(--disc);height:var(--disc);margin-right:calc(var(--disc)*.38);flex:none}' +
        '.wx .wx-album-list .wx-sleeve-mini .wx-art{width:100%;height:100%;border-radius:3px;box-shadow:2px 2px 6px #0008}' +
        '.wx .wx-album-list .wx-sleeve-mini::before{content:"";position:absolute;inset:2% -38% 2% 42%;border-radius:50%;box-shadow:0 0 0 1px #ffffff80;background:' +
        'radial-gradient(circle,#111 0 4%,rgb(var(--accent-wx)) 5% 22%,transparent 23%),' +
        'conic-gradient(transparent 8%,#ffffff66 23%,transparent 32%,transparent 60%,#ffffff33 74%,transparent 85%),' +
        'repeating-radial-gradient(circle,#090710 0 5%,#302939 6% 8%)}';
    }
    poster.insertBefore(styles, poster.firstChild);
    var timer;
    var limit = new Promise(function (resolve) { timer = root.setTimeout(resolve, 6000); });
    return Promise.race([Promise.all(pending), limit]).then(function () {
      root.clearTimeout(timer);
      Array.prototype.forEach.call(poster.querySelectorAll('img:not([src])'), function (image) { image.remove(); });
      // Ajustar las líneas largas en una copia aislada sin mover la historia activa.
      var host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-2000px;top:0;visibility:hidden;pointer-events:none';
      host.attachShadow({ mode: 'closed' }).appendChild(poster);
      document.body.appendChild(host);
      try {
        var unit = square ? 3.2 : 3.78;
        for (var step = 0; step < 8; step += 1) {
          poster.style.setProperty('--u', unit + 'px');
          if (page.scrollHeight <= page.clientHeight + 1) break;
          unit *= 0.94;
        }
      } finally {
        host.remove();
      }
      var xml = new XMLSerializer().serializeToString(poster);
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="' + SIZES[shape][1] +
        '" viewBox="0 0 378 ' + height + '"><foreignObject width="378" height="' + height + '">' +
        xml + '</foreignObject></svg>';
      return loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    }).then(function (image) {
      if (!image) throw new Error('No se pudo dibujar la historia');
      var canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = SIZES[shape][1];
      var context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      if (!context.getImageData(540, 10, 1, 1).data[3]) throw new Error('Imagen vacía');
      return canvas;
    });
  }

  // Si el motor no permite exportar HTML, conservar la alternativa de Canvas.
  function fromViewer(viewer, shape, spec, fallback) {
    return Promise.resolve().then(function () {
      return printStory(viewer, shape, spec);
    }).catch(fallback);
  }


  function bridge() {
    return root.SonarisAndroid && root.SonarisAndroid.bridge;
  }

  function toFile(canvas, filename) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(new root.File([blob], filename, { type: 'image/png' }));
        else reject(new Error('Sin imagen'));
      }, 'image/png');
    });
  }

  // El menú de compartir del dispositivo, solo si admite imágenes.
  function canShare() {
    if (bridge()) return true;
    var navigator = root.navigator;
    if (!navigator || !navigator.share || !navigator.canShare || !root.File) return false;
    try {
      return navigator.canShare({ files: [new root.File([''], 'a.png', { type: 'image/png' })] });
    } catch (error) {
      return false;
    }
  }

  function share(canvas, filename) {
    var android = bridge();
    if (android) {
      android.shareImage(canvas.toDataURL('image/png').split(',')[1], filename);
      return Promise.resolve();
    }
    return toFile(canvas, filename).then(function (file) {
      return root.navigator.share({ files: [file] }).catch(function (error) {
        if (error && error.name !== 'AbortError') throw error;
      });
    });
  }

  function download(canvas, filename) {
    var android = bridge();
    if (android && android.saveImage) {
      return android.saveImage(canvas.toDataURL('image/png').split(',')[1], filename)
        ? Promise.resolve() : Promise.reject(new Error('No se pudo guardar'));
    }
    var link = root.document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    root.document.body.appendChild(link);
    link.click();
    link.remove();
    return Promise.resolve();
  }

  root.SonarisWrappedCard = { fromViewer: fromViewer, entries: entries, paint: paint, render: render, paintStory: paintStory,
    renderStory: renderStory, canShare: canShare, share: share, download: download };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedCard;
})(typeof globalThis !== 'undefined' ? globalThis : this);
