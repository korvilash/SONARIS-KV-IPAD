// La imagen para compartir el año: formato vertical (1080×1920) o cuadrado (1080×1080).
(function (root) {
  'use strict';

  var FONT = '"Arial Black", "Roboto", Arial, sans-serif';
  var SIZES = { vertical: [1080, 1920], square: [1080, 1080] };

  function number(value) {
    return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  // Solo se dibujan portadas que el servidor permite leer (CORS); si no, se omiten.
  function loadImage(url) {
    return new Promise(function (resolve) {
      if (!url) return resolve(null);
      var image = new root.Image();
      image.crossOrigin = 'anonymous';
      image.onload = function () { resolve(image); };
      image.onerror = function () { resolve(null); };
      image.src = url;
    });
  }

  // Los tres puestos que se enseñan, con lo que haya de cada uno.
  function entries(numbers) {
    return [
      { label: 'ARTISTA N.º 1', kind: 'artists', item: numbers.artist },
      { label: 'CANCIÓN N.º 1', kind: 'tracks', item: numbers.song },
      { label: 'ÁLBUM N.º 1', kind: 'albums', item: numbers.album }
    ].filter(function (entry) { return entry.item; }).map(function (entry) {
      entry.name = entry.kind === 'tracks' ? entry.item.title : entry.item.name;
      entry.detail = entry.kind === 'artists' ? '' : entry.item.artist || '';
      return entry;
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

  function cover(context, image, x, y, size, round) {
    context.save();
    context.beginPath();
    if (round) context.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    else context.rect(x, y, size, size);
    context.fillStyle = 'rgba(255,255,255,0.12)';
    context.fill();
    if (image) {
      context.clip();
      var side = Math.min(image.width, image.height);
      context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, x, y, size, size);
    }
    context.restore();
  }

  function background(context, width, height) {
    context.fillStyle = '#0b0714';
    context.fillRect(0, 0, width, height);
    [[width, 0, '255,92,122'], [0, height, '124,92,255'], [width * 0.9, height * 0.75, '64,224,190']]
      .forEach(function (glow) {
        var fill = context.createRadialGradient(glow[0], glow[1], 0, glow[0], glow[1], width * 0.85);
        fill.addColorStop(0, 'rgba(' + glow[2] + ',0.55)');
        fill.addColorStop(1, 'rgba(' + glow[2] + ',0)');
        context.fillStyle = fill;
        context.fillRect(0, 0, width, height);
      });
    // Las ondas de sonar, la firma de Sonaris.
    context.strokeStyle = 'rgba(255,255,255,0.09)';
    context.lineWidth = 3;
    for (var ring = 1; ring < 9; ring += 1) {
      context.beginPath();
      context.arc(width, 0, ring * 110, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function wave(context, x, y, width, height) {
    var bars = 36;
    for (var bar = 0; bar < bars; bar += 1) {
      var tall = height * (25 + (bar * 53 % 76)) / 100;
      context.fillStyle = bar % 3 ? '#d7ff5f' : '#ff5c7a';
      context.fillRect(x + bar * width / bars, y - tall, width / bars * 0.55, tall);
    }
  }

  function paint(canvas, numbers, images, shape) {
    var size = SIZES[shape] || SIZES.vertical;
    var square = shape === 'square';
    canvas.width = size[0];
    canvas.height = size[1];
    var context = canvas.getContext('2d');
    background(context, size[0], size[1]);
    var list = entries(numbers);
    write(context, 'SONARIS KV', 70, square ? 100 : 130, 40, '#d7ff5f', 500);
    write(context, 'WRAPPED', 1010, square ? 100 : 130, 40, '#ffffff', 400, 'right');
    write(context, String(numbers.year), 70, square ? 250 : 380, square ? 150 : 240, '#ffffff', 940);
    if (numbers.userName) {
      write(context, 'El año de ' + numbers.userName, 74, square ? 305 : 450, 38, '#cfc6e6', 930);
    }
    var y = square ? 355 : 530;
    var side = square ? 150 : 260;
    var gap = square ? 22 : 56;
    list.forEach(function (entry, position) {
      cover(context, images[position], 70, y, side, entry.kind === 'artists');
      var x = 70 + side + 40;
      var width = 1010 - x;
      write(context, entry.label, x, y + side * 0.28, square ? 26 : 32, '#ff8fa3', width);
      write(context, entry.name, x, y + side * (square ? 0.62 : 0.56), square ? 46 : 58, '#ffffff', width);
      if (entry.detail) write(context, entry.detail, x, y + side * (square ? 0.88 : 0.76), square ? 28 : 36, '#cfc6e6', width);
      y += side + gap;
    });
    var base = square ? 990 : 1700;
    write(context, number(numbers.minutes), 70, base, square ? 100 : 170, '#d7ff5f', 700);
    write(context, 'minutos escuchados', 74, base + (square ? 46 : 70), square ? 30 : 42, '#ffffff', 700);
    if (square) wave(context, 700, base + 46, 310, 120);
    else wave(context, 70, 1870, 940, 70);
  }

  // `urlOf(tipo, puesto)` devuelve la dirección de la portada o nada.
  function render(numbers, urlOf, shape) {
    return Promise.all(entries(numbers).map(function (entry) {
      return Promise.resolve(urlOf(entry.kind, entry.item)).then(loadImage, function () { return null; });
    })).then(function (images) {
      var canvas = root.document.createElement('canvas');
      paint(canvas, numbers, images, shape);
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

  root.SonarisWrappedCard = { entries: entries, paint: paint, render: render, canShare: canShare, share: share,
    download: download };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedCard;
})(typeof globalThis !== 'undefined' ? globalThis : this);
