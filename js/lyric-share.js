// Compartir un fragmento de la letra: elegir versos, componer la tarjeta y
// entregarla al menú de compartir del sistema. No toca la reproducción ni la
// letra sincronizada: trabaja sobre una copia de los versos.
(function (root) {
  'use strict';

  var MAX_LINES = 8;
  var FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", Roboto, system-ui, sans-serif';
  var BRAND = ['#ffb400', '#ff6a00', '#f4220b'];
  var FORMATS = [
    { id: 'story', label: 'Historia', width: 1080, height: 1920, top: 200, bottom: 190 },
    { id: 'post', label: 'Publicación', width: 1080, height: 1350, top: 90, bottom: 80 },
    { id: 'square', label: 'Cuadrada', width: 1080, height: 1080, top: 70, bottom: 64 }
  ];
  var STYLES = [
    { id: 'cover', label: 'Portada' },
    { id: 'sonaris', label: 'Sonaris' },
    { id: 'color', label: 'Color' },
    { id: 'light', label: 'Claro' }
  ];

  function byIdIn(list, id) {
    for (var index = 0; index < list.length; index += 1) {
      if (list[index].id === id) return list[index];
    }
    return list[0];
  }

  // ---- Versos y selección

  // Los versos con texto, tanto de letra sincronizada como sin sincronizar.
  function linesFrom(state) {
    var result = { lines: [], active: -1 };
    if (!state) return result;
    if (state.status === 'synced') {
      (state.lines || []).forEach(function (line, index) {
        var text = String(line.text || '').trim();
        if (!text) return;
        if (index <= state.activeIndex) result.active = result.lines.length;
        result.lines.push(text);
      });
    } else if (state.status === 'plain') {
      result.lines = String(state.plainLyrics || '').split(/\r?\n/)
        .map(function (line) { return line.trim(); }).filter(Boolean);
    }
    return result;
  }

  // La selección es siempre un tramo seguido: { start, end } o null.
  function pick(range, index) {
    function result(next, full) { return { range: next, full: Boolean(full) }; }
    if (!range) return result({ start: index, end: index });
    if (index === range.start) {
      return result(range.start === range.end ? null : { start: range.start + 1, end: range.end });
    }
    if (index === range.end) return result({ start: range.start, end: range.end - 1 });
    // Tocar un verso de en medio recorta hasta él.
    if (index > range.start && index < range.end) return result({ start: range.start, end: index });
    var next = { start: Math.min(range.start, index), end: Math.max(range.end, index) };
    if (next.end - next.start < MAX_LINES) return result(next);
    if (index === range.start - 1 || index === range.end + 1) return result(range, true);
    return result({ start: index, end: index });
  }

  // ---- Composición del texto

  function characters(word) {
    if (root.Intl && root.Intl.Segmenter) {
      return Array.from(new root.Intl.Segmenter().segment(word), function (part) { return part.segment; });
    }
    return Array.from(word);
  }

  // Parte un verso en filas; una palabra que no cabe (o texto sin espacios) se corta.
  function wrap(context, text, width) {
    var rows = [];
    var row = '';
    String(text).split(/\s+/).filter(Boolean).forEach(function (word) {
      var candidate = row ? row + ' ' + word : word;
      if (context.measureText(candidate).width <= width) {
        row = candidate;
        return;
      }
      if (row) rows.push(row);
      row = '';
      if (context.measureText(word).width <= width) {
        row = word;
        return;
      }
      characters(word).forEach(function (character) {
        if (row && context.measureText(row + character).width > width) {
          rows.push(row);
          row = '';
        }
        row += character;
      });
    });
    if (row) rows.push(row);
    return rows;
  }

  function font(size, weight) { return (weight || 800) + ' ' + size + 'px ' + FONT; }

  // La letra más grande con la que todos los versos caben en el hueco.
  function fit(context, lines, width, height, largest) {
    var size = largest;
    var blocks, total;
    for (;;) {
      context.font = font(size);
      blocks = lines.map(function (line) { return wrap(context, line, width); });
      total = blocks.reduce(function (sum, rows) { return sum + rows.length * size * 1.2; }, 0) +
        (blocks.length - 1) * size * 0.34;
      if (total <= height || size <= 22) return { size: size, blocks: blocks, height: total };
      size -= 2;
    }
  }

  function clip(context, text, width) {
    var value = String(text || '');
    if (context.measureText(value).width <= width) return value;
    var parts = characters(value);
    while (parts.length && context.measureText(parts.join('') + '…').width > width) parts.pop();
    return parts.join('').trim() + '…';
  }

  // ---- Dibujo

  function roundedPath(context, x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
  }

  function drawRounded(context, image, x, y, size, radius) {
    context.save();
    roundedPath(context, x, y, size, size, radius);
    // La sombra separa la portada de un fondo de su mismo color.
    context.shadowColor = 'rgba(0, 0, 0, .38)';
    context.shadowBlur = size / 5;
    context.shadowOffsetY = size / 24;
    context.fillStyle = 'rgba(127, 127, 127, .3)';
    context.fill();
    context.shadowColor = 'transparent';
    if (image) {
      context.clip();
      // Recorte centrado por si la portada no es cuadrada.
      var side = Math.min(image.width, image.height);
      context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, x, y, size, size);
    }
    context.restore();
  }

  function makeCanvas(width, height) {
    var canvas = root.document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  // Una pasada de media móvil sobre cada fila (o columna) de píxeles.
  function boxPass(from, to, lines, length, step, stride, radius) {
    var size = radius * 2 + 1;
    for (var line = 0; line < lines; line += 1) {
      var start = line * stride;
      for (var channel = 0; channel < 4; channel += 1) {
        var base = start + channel;
        var sum = from[base] * (radius + 1);
        for (var near = 1; near <= radius; near += 1) sum += from[base + Math.min(near, length - 1) * step];
        for (var index = 0; index < length; index += 1) {
          to[base + index * step] = sum / size;
          sum += from[base + Math.min(index + radius + 1, length - 1) * step] -
            from[base + Math.max(index - radius, 0) * step];
        }
      }
    }
  }

  // Tres medias móviles seguidas se ven como un desenfoque gaussiano.
  function blurPixels(pixels, width, height, radius) {
    var other = new Uint8ClampedArray(pixels.length);
    for (var pass = 0; pass < 3; pass += 1) {
      boxPass(pixels, other, height, width, 4, width * 4, radius);
      boxPass(other, pixels, width, height, width * 4, 4, radius);
    }
  }

  // Safari no tiene ctx.filter: se desenfoca a un cuarto del tamaño y se amplía suavizado.
  // El resultado se guarda para que cambiar de estilo no lo repita.
  function blurred(context, images, width, height) {
    var key = width + 'x' + height;
    images.blurred = images.blurred || {};
    var canvas = images.blurred[key];
    if (!canvas) {
      canvas = images.blurred[key] = makeCanvas(Math.round(width / 4), Math.round(height / 4));
      var small = canvas.getContext('2d');
      var side = Math.max(canvas.width, canvas.height) * 1.1;
      small.imageSmoothingQuality = 'high';
      small.drawImage(images.cover, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side);
      var data = small.getImageData(0, 0, canvas.width, canvas.height);
      blurPixels(data.data, canvas.width, canvas.height, 7);
      small.putImageData(data, 0, 0);
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(canvas, 0, 0, width, height);
  }

  // Color medio de la portada, dando más peso a los tonos vivos.
  function coverColor(image) {
    try {
      var canvas = makeCanvas(24, 24);
      var context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, 24, 24);
      var data = context.getImageData(0, 0, 24, 24).data;
      var total = 0, red = 0, green = 0, blue = 0;
      for (var index = 0; index < data.length; index += 4) {
        var high = Math.max(data[index], data[index + 1], data[index + 2]);
        var low = Math.min(data[index], data[index + 1], data[index + 2]);
        var weight = 1 + (high - low) / 16;
        red += data[index] * weight;
        green += data[index + 1] * weight;
        blue += data[index + 2] * weight;
        total += weight;
      }
      return [Math.round(red / total), Math.round(green / total), Math.round(blue / total)];
    } catch (error) {
      return null;
    }
  }

  function luminance(color) {
    var linear = color.map(function (value) {
      value /= 255;
      return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  }

  // Fondo liso legible: o claro con texto oscuro o bastante oscuro para texto blanco.
  function readable(color) {
    var level = luminance(color);
    if (level > 0.45) return { background: color, ink: '#14110f', soft: 'rgba(20, 17, 15, .68)' };
    var shade = color.slice();
    while (luminance(shade) > 0.14) {
      shade = shade.map(function (value) { return Math.floor(value * 0.9); });
    }
    return { background: shade, ink: '#ffffff', soft: 'rgba(255, 255, 255, .74)' };
  }

  function brandGradient(context, x, y, width, height) {
    var gradient = context.createLinearGradient(x, y, x + width, y + height);
    gradient.addColorStop(0, BRAND[0]);
    gradient.addColorStop(0.5, BRAND[1]);
    gradient.addColorStop(1, BRAND[2]);
    return gradient;
  }

  function background(context, style, format, images) {
    var width = format.width;
    var height = format.height;
    if (style === 'light') {
      context.fillStyle = '#f5efe6';
      context.fillRect(0, 0, width, height);
      context.fillStyle = brandGradient(context, 0, 0, width, 0);
      context.fillRect(0, 0, width, 16);
      return { ink: '#181310', soft: 'rgba(24, 19, 16, .62)', accent: '#e4500a' };
    }
    if (style === 'color') {
      var colors = readable((images.cover && coverColor(images.cover)) || [196, 78, 24]);
      context.fillStyle = 'rgb(' + colors.background.join(',') + ')';
      context.fillRect(0, 0, width, height);
      return { ink: colors.ink, soft: colors.soft, accent: colors.ink };
    }
    context.fillStyle = '#0b0908';
    context.fillRect(0, 0, width, height);
    if (style === 'cover' && images.cover) {
      blurred(context, images, width, height);
      var veil = context.createLinearGradient(0, 0, 0, height);
      veil.addColorStop(0, 'rgba(0, 0, 0, .5)');
      veil.addColorStop(0.55, 'rgba(0, 0, 0, .62)');
      veil.addColorStop(1, 'rgba(0, 0, 0, .78)');
      context.fillStyle = veil;
      context.fillRect(0, 0, width, height);
    } else {
      // Dos arcos que recuerdan la S del logotipo.
      context.save();
      context.lineCap = 'round';
      context.lineWidth = 150;
      context.globalAlpha = 0.9;
      context.strokeStyle = brandGradient(context, width * 0.5, 0, width * 0.5, 400);
      context.beginPath();
      context.arc(width + 40, 20, 300, Math.PI * 0.45, Math.PI * 1.05);
      context.stroke();
      context.globalAlpha = 0.55;
      context.strokeStyle = brandGradient(context, 0, height - 400, width * 0.5, 400);
      context.beginPath();
      context.arc(-40, height - 10, 300, Math.PI * 1.45, Math.PI * 2.05);
      context.stroke();
      context.restore();
    }
    return { ink: '#ffffff', soft: 'rgba(255, 255, 255, .72)', accent: BRAND[0] };
  }

  // data: { lines, title, artist }; images: { cover, logo } (pueden faltar).
  function paint(canvas, data, images, styleId, formatId) {
    var format = byIdIn(FORMATS, formatId);
    var style = byIdIn(STYLES, styleId).id;
    canvas.width = format.width;
    canvas.height = format.height;
    var context = canvas.getContext('2d');
    var colors = background(context, style, format, images);
    var margin = 90;
    var width = format.width - margin * 2;
    var top = format.top;
    context.textBaseline = 'alphabetic';
    context.textAlign = 'left';

    // Cabecera: portada, canción y artista.
    var cover = format.id === 'square' ? 150 : 184;
    drawRounded(context, images.cover, margin, top, cover, 24);
    var textLeft = margin + cover + 34;
    var textWidth = format.width - margin - textLeft;
    context.fillStyle = colors.ink;
    context.font = font(46);
    context.fillText(clip(context, data.title, textWidth), textLeft, top + cover / 2 - 8);
    context.fillStyle = colors.soft;
    context.font = font(36, 600);
    context.fillText(clip(context, data.artist, textWidth), textLeft, top + cover / 2 + 48);

    // La letra, protagonista, centrada en el espacio que queda.
    var footer = format.height - format.bottom;
    var quote = format.id === 'square' ? 56 : 96;
    var from = top + cover + quote + 40;
    var space = footer - 110 - from;
    var layout = fit(context, data.lines, width, space, format.id === 'square' ? 70 : 84);
    var y = from + Math.max(0, (space - layout.height) / 2);
    context.fillStyle = colors.accent;
    context.font = font(quote * 2);
    context.fillText('“', margin - 6, y + quote * 0.7);
    context.fillStyle = colors.ink;
    context.font = font(layout.size);
    layout.blocks.forEach(function (rows) {
      rows.forEach(function (row) {
        context.fillText(row, margin, y + layout.size * 0.95);
        y += layout.size * 1.2;
      });
      y += layout.size * 0.34;
    });

    // Firma: logotipo, nombre y unas barras de sonido.
    if (images.logo) drawRounded(context, images.logo, margin, footer - 72, 72, 18);
    context.fillStyle = colors.ink;
    context.font = font(34, 900);
    context.fillText('SONARIS KV', margin + (images.logo ? 94 : 0), footer - 24);
    context.fillStyle = style === 'color' ? colors.soft : brandGradient(context, format.width - margin - 190, 0, 190, 0);
    [26, 48, 34, 64, 44, 70, 30, 52, 22].forEach(function (bar, index) {
      var x = format.width - margin - 9 * 22 + index * 22 + 10;
      roundedPath(context, x, footer - 36 - bar / 2, 10, bar, 5);
      context.fill();
    });
  }

  // ---- Imágenes y archivo

  // Sin permiso CORS la portada no se puede dibujar: se compone sin ella.
  function loadImage(url) {
    return new Promise(function (resolve) {
      if (!url) return resolve(null);
      var image = new root.Image();
      if (!/^(data|blob):/.test(url)) image.crossOrigin = 'anonymous';
      var done = function (value) {
        root.clearTimeout(timer);
        resolve(value);
      };
      var timer = root.setTimeout(function () { done(null); }, 8000);
      image.onload = function () { done(image); };
      image.onerror = function () { done(null); };
      image.src = url;
    });
  }

  function toBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo crear la imagen.'));
      }, 'image/png');
    });
  }

  function fileName(title) {
    var name = String(title || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
    return 'sonaris-' + (name || 'letra') + '-' + Date.now() + '.png';
  }

  function canShareFiles() {
    var navigator = root.navigator;
    if (!navigator || !navigator.share || !navigator.canShare || !root.File) return false;
    try {
      return navigator.canShare({ files: [new root.File([''], 'a.png', { type: 'image/png' })] });
    } catch (error) {
      return false;
    }
  }

  // ---- Pantalla

  var screen = null;

  function node(tag, className, text) {
    var element = root.document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function button(className, text, run) {
    var element = node('button', className, text);
    element.type = 'button';
    element.addEventListener('click', run);
    return element;
  }

  function close() {
    if (!screen) return;
    if (screen.url) root.URL.revokeObjectURL(screen.url);
    screen.element.remove();
    screen = null;
  }

  // «Atrás»: de la tarjeta a los versos y de los versos fuera.
  function back() {
    if (!screen) return false;
    if (screen.step === 'card') showLines();
    else close();
    return true;
  }

  function frame(title, backText, backRun) {
    screen.element.textContent = '';
    var card = node('div', 'lyric-share-card');
    var heading = node('div', 'lyric-share-heading');
    heading.appendChild(button('lyric-share-link', backText, backRun));
    heading.appendChild(node('h2', '', title));
    heading.appendChild(node('span', 'lyric-share-spacer'));
    card.appendChild(heading);
    screen.element.appendChild(card);
    return card;
  }

  function showLines() {
    screen.step = 'lines';
    var current = screen;
    var card = frame('Elige los versos', 'Cancelar', close);
    var list = node('div', 'lyric-share-lines');
    var status = node('p', 'lyric-share-status');
    status.setAttribute('role', 'status');
    var confirm = button('primary-button lyric-share-confirm', 'Crear tarjeta', showCard);
    var rows = current.lines.map(function (text, index) {
      var row = button('lyric-share-line', text, function () {
        var choice = pick(current.range, index);
        current.range = choice.range;
        mark(choice.full);
      });
      list.appendChild(row);
      return row;
    });
    function mark(full) {
      var range = current.range;
      rows.forEach(function (row, index) {
        var selected = Boolean(range) && index >= range.start && index <= range.end;
        row.classList.toggle('is-selected', selected);
        row.setAttribute('aria-pressed', String(selected));
      });
      var count = range ? range.end - range.start + 1 : 0;
      status.textContent = full ? 'Como máximo ' + MAX_LINES + ' versos seguidos.' :
        count ? count + (count === 1 ? ' verso elegido' : ' versos elegidos') :
          'Toca un verso; toca otro para ampliar la selección.';
      confirm.disabled = !count;
    }
    card.appendChild(list);
    card.appendChild(status);
    card.appendChild(confirm);
    mark(false);
    var first = current.range ? rows[current.range.start] : null;
    if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center' });
  }

  function showCard() {
    if (!screen || !screen.range) return;
    screen.step = 'card';
    var current = screen;
    var android = root.SonarisAndroid && root.SonarisAndroid.bridge ? root.SonarisAndroid : null;
    var shares = Boolean(android) || canShareFiles();
    var card = frame('Tu tarjeta', 'Versos', showLines);
    var preview = node('div', 'lyric-share-preview');
    // Codificar el PNG es lo lento (el WebView lo deja para los ratos libres): en Android la
    // vista previa es el propio lienzo y el PNG se crea solo al compartir o guardar.
    var image = node(android ? 'canvas' : 'img', 'lyric-share-image');
    if (android) image.setAttribute('role', 'img');
    image.setAttribute(android ? 'aria-label' : 'alt', 'Tarjeta con los versos elegidos');
    preview.appendChild(image);
    var status = node('p', 'lyric-share-status', 'Creando la imagen…');
    status.setAttribute('role', 'status');
    var generation = 0;
    var blob = null;
    var painted = false;

    // Se avisa antes porque crear el PNG ocupa un momento.
    function encode(use, failure) {
      if (!painted) return;
      var request = generation;
      status.textContent = 'Preparando la imagen…';
      root.setTimeout(function () {
        if (screen !== current || request !== generation) return;
        try {
          use(image.toDataURL('image/png').split(',')[1]);
        } catch (error) {
          status.textContent = failure;
        }
      }, 30);
    }

    function group(items, key, label) {
      var row = node('div', 'lyric-share-options lyric-share-' + key + 's');
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', label);
      items.forEach(function (item) {
        var option = button('lyric-share-option', item.label, function () {
          current[key] = item.id;
          Array.prototype.forEach.call(row.children, function (other) {
            other.setAttribute('aria-pressed', String(other === option));
          });
          render();
        });
        option.setAttribute('aria-pressed', String(current[key] === item.id));
        row.appendChild(option);
      });
      return row;
    }

    function name() { return fileName(current.title); }

    // La imagen ya está creada al pulsar: Safari solo abre su menú en el propio toque.
    function share() {
      if (android) {
        encode(function (data) {
          android.shareImage(data, name());
          status.textContent = '';
        }, 'No se pudo compartir la imagen.');
        return;
      }
      if (!blob) return;
      var file = new root.File([blob], name(), { type: 'image/png' });
      root.navigator.share({ files: [file] }).catch(function (error) {
        if (error && error.name === 'AbortError') return;
        status.textContent = 'No se pudo abrir el menú. Mantén pulsada la imagen para guardarla.';
      });
    }

    function save() {
      if (android) {
        encode(function (data) {
          status.textContent = android.saveImage(data, name()) ?
            'Guardada en Imágenes › Sonaris KV.' : 'No se pudo guardar la imagen.';
        }, 'No se pudo guardar la imagen.');
        return;
      }
      if (!blob) return;
      // iOS no deja escribir en Fotos desde la web: se hace desde su propio menú.
      if (shares) {
        status.textContent = 'En el menú, toca «Guardar imagen» para dejarla en Fotos.';
        share();
        return;
      }
      var link = node('a');
      link.href = current.url;
      link.download = name();
      root.document.body.appendChild(link);
      link.click();
      link.remove();
    }

    var shareButton = button('primary-button lyric-share-send', 'Compartir', share);
    var saveButton = button('lyric-share-save', 'Guardar imagen', save);
    var actions = node('div', 'lyric-share-actions');
    shareButton.hidden = !shares;
    actions.appendChild(shareButton);
    actions.appendChild(saveButton);

    function render() {
      var request = ++generation;
      blob = null;
      painted = false;
      shareButton.disabled = true;
      saveButton.disabled = true;
      status.textContent = 'Creando la imagen…';
      current.images.then(function (images) {
        if (screen !== current || request !== generation) return null;
        var canvas = android ? image : makeCanvas(1, 1);
        paint(canvas, {
          lines: current.lines.slice(current.range.start, current.range.end + 1),
          title: current.title,
          artist: current.artist
        }, images, current.style, current.format);
        if (android) {
          ready(images);
          return null;
        }
        return toBlob(canvas).then(function (result) {
          if (screen !== current || request !== generation) return;
          blob = result;
          if (current.url) root.URL.revokeObjectURL(current.url);
          current.url = root.URL.createObjectURL(result);
          image.src = current.url;
          ready(images);
        });
      }).catch(function () {
        if (screen === current && request === generation) status.textContent = 'No se pudo crear la imagen.';
      });
    }

    function ready(images) {
      painted = true;
      shareButton.disabled = false;
      saveButton.disabled = false;
      var notes = images.cover ? [] : ['No se pudo usar la portada; la tarjeta va sin ella.'];
      // Sin HTTPS, Safari no ofrece su menú de compartir.
      if (!shares) notes.push('Sin menú de compartir (hace falta HTTPS): mantén pulsada la imagen para guardarla.');
      status.textContent = notes.join(' ');
    }

    card.appendChild(preview);
    card.appendChild(group(STYLES, 'style', 'Estilo'));
    card.appendChild(group(FORMATS, 'format', 'Formato'));
    card.appendChild(status);
    card.appendChild(actions);
    render();
  }

  // options: { lines, active, title, artist, coverUrl, logoUrl }
  function open(options) {
    close();
    var element = node('section', 'lyric-share');
    element.setAttribute('role', 'dialog');
    element.setAttribute('aria-label', 'Compartir fragmento de letra');
    screen = {
      element: element,
      step: 'lines',
      lines: options.lines.slice(),
      range: options.active >= 0 ? { start: options.active, end: options.active } : null,
      title: options.title || 'Canción',
      artist: options.artist || '',
      style: 'cover',
      format: 'story',
      url: '',
      images: Promise.all([loadImage(options.coverUrl), loadImage(options.logoUrl)]).then(function (list) {
        return { cover: list[0], logo: list[1] };
      })
    };
    root.document.body.appendChild(element);
    showLines();
  }

  var api = {
    MAX_LINES: MAX_LINES,
    FORMATS: FORMATS,
    STYLES: STYLES,
    linesFrom: linesFrom,
    pick: pick,
    wrap: wrap,
    blurPixels: blurPixels,
    fit: fit,
    paint: paint,
    fileName: fileName,
    open: open,
    close: close,
    back: back,
    isOpen: function () { return Boolean(screen); }
  };
  root.SonarisLyricShare = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
