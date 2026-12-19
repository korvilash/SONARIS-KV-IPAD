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
    context.fillStyle = 'rgba(255,255,255,0.12)';
    context.fill();
    if (image) {
      context.clip();
      photo(context, image, x, y, size, size);
    }
    context.restore();
  }

  function background(context, width, height, year) {
    var palette = theme(year);
    context.fillStyle = palette.middle;
    context.fillRect(0, 0, width, height);
    [[width, 0, palette.primary], [0, height, palette.secondary], [width * 0.9, height * 0.75, palette.secondary]]
      .forEach(function (glow) {
        var fill = context.createRadialGradient(glow[0], glow[1], 0, glow[0], glow[1], width * 0.85);
        fill.addColorStop(0, 'rgba(' + glow[2] + ',0.55)');
        fill.addColorStop(1, 'rgba(' + glow[2] + ',0)');
        context.fillStyle = fill;
        context.fillRect(0, 0, width, height);
      });
    // Filetes de la edición y marca de imprenta en el margen.
    context.fillStyle = SOFT;
    context.fillRect(32, 24, width - 64, 3);
    context.fillRect(32, height - 27, width - 64, 3);
    for (var mark = 0; mark < 24; mark += 1) {
      context.fillRect(width - 230 + mark * 8, height - 51, 2 + mark % 4, 18);
    }
    // Las ondas de sonar, la firma de Sonaris.
    context.strokeStyle = 'rgba(255,255,255,0.09)';
    for (var ring = 1; ring < 9; ring += 1) {
      context.beginPath();
      context.lineWidth = ring === 6 ? 38 : 4;
      context.arc(width, 0, ring * 110, 0, Math.PI * 2);
      context.stroke();
    }
  }

  // El logo de Sonaris y su rótulo.
  function brand(context, logo, year, x, y, size) {
    if (logo) cover(context, logo, x, y, size, false);
    var left = logo ? x + size + 28 : x;
    write(context, 'SONARIS KV', left, y + size * 0.48, Math.round(size * 0.38), '#ffffff', 600);
    write(context, 'WRAPPED ' + year, left, y + size * 0.86, Math.round(size * 0.25), accent(year), 600);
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

  function chart(context, title, list, images, x, y, width, row, thumbs) {
    context.fillStyle = SOFT;
    context.fillRect(x - 16, y - 46, width + 32, 5 * row + 88);
    write(context, title, x, y, 34, '#a33222', width);
    list.forEach(function (entry, position) {
      var top = y + 30 + position * row;
      var side = row - 18;
      var left = x;
      write(context, String(entry.rank), left, top + side * 0.66, thumbs ? 46 : 36, '#a33222', 60);
      left += thumbs ? 62 : 48;
      if (thumbs) {
        cover(context, images[position], left, top, side, entry.kind === 'artists');
        left += side + 26;
      }
      var room = x + width - left;
      write(context, entry.name, left, top + side * (entry.detail ? 0.46 : 0.66), thumbs ? 42 : 34, '#211431', room);
      if (entry.detail) write(context, entry.detail, left, top + side * 0.86, thumbs ? 28 : 24, '#503952', room);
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
    brand(context, logo, numbers.year, 70, 60, square ? 110 : 140);
    if (square) {
      chart(context, 'TOP ARTISTAS', artists, images, 70, 290, 440, 108, false);
      chart(context, 'TOP CANCIONES', songs, songImages, 570, 290, 440, 108, false);
    } else {
      chart(context, 'TOP ARTISTAS', artists, images, 70, 300, 940, 108, true);
      chart(context, 'TOP CANCIONES', songs, songImages, 70, 950, 940, 108, true);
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
  //   covers: [{kind, item}], rows: [{rank, name, detail, kind, item}], chips: [], icon, card: {item, rank} }
  function wanted(spec) {
    var list = [spec.image || null, spec.card ? { kind: 'artists', item: spec.card.item } : null];
    return list.concat(spec.covers || [], spec.rows || [], (spec.cards || []).map(function (card) {
      return { kind: 'artists', item: card.item };
    }));
  }

  // El cromo se dibuja a 700×1000 y se escala al hueco.
  function artistCard(context, card, image, left, top, size) {
    var width = 700;
    var height = 1000;
    var gold = card.rank === 1;
    var strip = 170;
    context.save();
    context.translate(left, top);
    context.scale(size / width, size / width);
    context.save();
    box(context, 0, 0, width, height, 90);
    context.clip();
    context.fillStyle = '#1b1040';
    context.fillRect(0, 0, width, height);
    if (image) photo(context, image, 0, 0, width - strip, height);
    var shade = context.createLinearGradient(0, height * 0.55, 0, height);
    shade.addColorStop(0, 'rgba(10,5,24,0)');
    shade.addColorStop(1, 'rgba(10,5,24,0.96)');
    context.fillStyle = shade;
    context.fillRect(0, 0, width - strip, height);
    context.fillStyle = gold ? '#e9b53a' : '#7c5cff';
    context.fillRect(width - strip, 0, strip, height);
    context.restore();
    box(context, 0, 0, width, height, 90);
    context.strokeStyle = gold ? '#ffd666' : '#e9e4ff';
    context.lineWidth = 14;
    context.stroke();
    write(context, '#' + card.rank, 50, 140, 110, '#ffffff', 300);
    // La palabra más larga tiene que caber entera.
    var title = String(card.item.name).toUpperCase();
    var room = width - strip - 70;
    var points = 70;
    context.font = '900 ' + points + 'px ' + FONT;
    while (points > 36 && title.split(/\s+/).some(function (word) { return context.measureText(word).width > room; })) {
      points -= 2;
      context.font = '900 ' + points + 'px ' + FONT;
    }
    wrap(context, title, points, room, 3).forEach(function (line, position, lines) {
      write(context, line, 40, height - 60 - (lines.length - 1 - position) * (points + 6), points, '#ffffff', room);
    });
    context.translate(width - strip / 2, height / 2);
    context.rotate(Math.PI / 2);
    write(context, 'SONARIS  WRAPPED', -135, 20, 58, '#120b1c', 620, 'center');
    write(context, 'ARTISTA N.º ' + card.rank, 335, 10, 30, '#120b1c', 230, 'center');
    context.restore();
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
    if (spec.kicker) paragraph(String(spec.kicker).toUpperCase(), 44, accent(spec.year), 3, 36);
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
    if (spec.image) piece(660, function (y) { cover(context, single, middle - 310, y, 620, false); });
    if (spec.card) piece(1040, function (y) { artistCard(context, spec.card, images[1], 190, y, 700); });
    if (spec.cards) {
      // La número uno arriba y en grande; las otras, de dos en dos.
      var first = 2 + (spec.covers || []).length + (spec.rows || []).length;
      var rows = Math.ceil((spec.cards.length - 1) / 2);
      piece(620 + rows * 400, function (y) {
        spec.cards.forEach(function (card, position) {
          var image = images[first + position];
          if (!position) return artistCard(context, card, image, middle - 200, y + 10, 400);
          var alone = position % 2 === 1 && position === spec.cards.length - 1;
          var x = alone ? middle - 130 : middle - 285 + ((position - 1) % 2) * 310;
          artistCard(context, card, image, x, y + 610 + Math.floor((position - 1) / 2) * 400, 260);
        });
      });
    }
    if (spec.covers) {
      piece(440, function (y) {
        var count = spec.covers.length;
        var side = 360;
        var step = count > 1 ? Math.min(side, (940 - side) / (count - 1)) : 0;
        var left = middle - (side + step * (count - 1)) / 2;
        for (var position = count - 1; position >= 0; position -= 1) {
          cover(context, rest[position], left + position * step, y + 20, side, false);
        }
      });
    }
    if (spec.rank) paragraph(spec.rank, 130, accent(spec.year), 1, 0);
    if (spec.hero) {
      piece(380, function (y) { write(context, spec.hero, middle, y + 320, 340, '#ffffff', 940, 'center'); });
    }
    if (spec.title) paragraph(spec.title, 84, '#ffffff', 3, 16);
    if (spec.subtitle) paragraph(spec.subtitle, 44, SOFT, 4, 24);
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
        piece(142, function (y) {
          var left = 70;
          if (row.rank) {
            write(context, String(row.rank), left, y + 80, 52, '#ff8fa3', 70);
            left += 80;
          }
          if (row.item) {
            cover(context, rest[offset + position], left, y + 6, 112, row.kind === 'artists');
            left += 142;
          }
          write(context, row.name, left, y + (row.detail ? 58 : 80), 46, '#ffffff', 1010 - left);
          if (row.detail) write(context, row.detail, left, y + 104, 32, SOFT, 1010 - left);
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
    if (spec.note) paragraph(spec.note, 32, SOFT, 3, 0);
    return found;
  }

  function paintStory(canvas, spec, images, logo, icon) {
    canvas.width = SIZES.vertical[0];
    canvas.height = SIZES.vertical[1];
    var context = canvas.getContext('2d');
    background(context, 1080, 1920, spec.year);
    brand(context, logo, spec.year, 70, 60, 110);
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

  root.SonarisWrappedCard = { entries: entries, paint: paint, render: render, paintStory: paintStory,
    renderStory: renderStory, canShare: canShare, share: share, download: download };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedCard;
})(typeof globalThis !== 'undefined' ? globalThis : this);
