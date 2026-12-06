// Imagen descargable de cada historia del Wrapped (1080×1920).
(function (root) {
  'use strict';

  var COLORS = [
    ['#160a2e', '#ff4fa3'], ['#0b1c14', '#a6e22e'], ['#240d08', '#ff7a45'],
    ['#07112e', '#3dd6c4'], ['#260a1d', '#ff7ac8'], ['#08080a', '#1ed760']
  ];

  function count(value, one, many) { return value + ' ' + (value === 1 ? one : many); }

  function plays(item) { return count(item.listen_count, 'escucha', 'escuchas'); }

  function entry(kind, item) { return { kind: kind, item: item }; }

  // Qué enseña la imagen de cada historia: título, cifra o nombre, líneas y portadas.
  function describe(slide, data, months, userName) {
    var card = { title: 'Mi ' + data.year, big: '', lines: [], images: [] };
    function numbered(items, name) {
      return items.slice(0, 5).map(function (item, position) { return (position + 1) + '  ' + name(item); });
    }
    function titleOf(item) { return item.title || item.name; }
    if (slide.type === 'first') {
      card.title = 'Mi primera canción de ' + data.year;
      card.big = slide.song.title;
      card.lines = [slide.song.artist];
      card.images = [entry('tracks', slide.song)];
    } else if (slide.type === 'plays') {
      card.title = 'Le di al play';
      card.big = String(data.listen_count);
      card.lines = ['veces en ' + data.year];
    } else if (slide.type === 'time') {
      card.title = 'Mi tiempo con la música';
      card.big = String(slide.minutes);
      card.lines = ['minutos escuchados'];
    } else if (slide.type === 'bestday') {
      card.title = 'El día que no paré';
      card.big = slide.day.date.slice(8, 10) + ' ' + months[Number(slide.day.date.slice(5, 7)) - 1];
      card.lines = [plays(slide.day)];
    } else if (slide.type === 'streak') {
      card.title = 'Mi racha más larga';
      card.big = String(data.longest_streak);
      card.lines = [data.longest_streak === 1 ? 'día con música' : 'días seguidos con música'];
    } else if (slide.type === 'clock') {
      card.title = 'Mi reloj musical';
      card.lines = slide.parts.map(function (part) { return part.label + '  ' + Math.round(part.share * 100) + ' %'; });
    } else if (slide.type === 'quiz') {
      card.title = slide.subject.question;
      // Orden alfabético para no delatar la respuesta.
      card.lines = slide.items.map(titleOf).sort(function (a, b) { return a.localeCompare(b); });
    } else if (slide.type === 'winner') {
      card.title = slide.subject.winner;
      card.big = titleOf(slide.item);
      card.lines = (slide.subject.key === 'artists' || !slide.item.artist ? [] : [slide.item.artist]).concat(plays(slide.item));
      card.images = [entry(slide.subject.key, slide.item)];
    } else if (slide.type === 'countdown') {
      card.title = 'Mi canción número ' + slide.place;
      card.big = slide.song.title;
      card.lines = [slide.song.artist, plays(slide.song)];
      card.images = [entry('tracks', slide.song)];
    } else if (slide.type === 'topsongs' || slide.type === 'top') {
      var kind = slide.type === 'top' ? slide.subject.key : 'tracks';
      card.title = slide.type === 'top' ? slide.subject.top : 'Mis canciones';
      card.lines = numbered(slide.items, titleOf);
      card.images = slide.items.slice(0, 3).map(function (item) { return entry(kind, item); });
    } else if (slide.type === 'songstory') {
      card.title = 'La historia de mi canción';
      card.big = slide.song.title;
      card.lines = [slide.song.artist, plays(slide.song)];
      card.images = [entry('tracks', slide.song)];
    } else if (slide.type === 'genres') {
      card.title = 'Mis géneros';
      card.lines = numbered(slide.genres, function (genre) { return genre.name; });
    } else if (slide.type === 'age') {
      card.title = 'Mi edad musical';
      card.big = String(slide.age.age);
      card.lines = ['Mi música es, de media, de ' + slide.age.year];
    } else if (slide.type === 'discovery') {
      card.title = 'Mi mundo musical';
      card.lines = [data.unique.artists + ' artistas', data.unique.albums + ' álbumes',
        data.unique.tracks + ' canciones'];
    } else if (slide.type === 'lie') {
      card.title = 'Dos verdades y una mentira';
      card.lines = slide.statements.map(function (statement) { return statement.text; });
    } else if (slide.type === 'evolution') {
      card.title = 'Así fue mi año';
      card.lines = slide.months.filter(function (month) { return month.listen_count; })
        .map(function (month) { return months[month.month - 1] + '  ' + month.listen_count; });
    } else if (slide.type === 'month') {
      card.title = 'Mi mes más musical';
      card.big = months[slide.month.month - 1];
      card.lines = [plays(slide.month)];
    } else if (slide.type === 'phases') {
      card.title = 'Mis etapas';
      card.lines = slide.months.map(function (month) {
        return months[month.month - 1].slice(0, 3) + '  ' + month.name;
      });
    } else if (slide.type === 'personality') {
      card.title = 'Mi personalidad musical';
      card.big = slide.personality.emoji + ' ' + slide.personality.name;
      card.lines = [slide.personality.why];
    } else if (slide.type === 'summary') {
      card.title = 'Mi ' + data.year + ' en Sonaris';
      card.sections = [['Top artistas', 'artists', data.top_artists], ['Top canciones', 'tracks', data.top_tracks]]
        .map(function (group) {
          return { title: group[0], kind: group[1], names: numbered(group[2] || [], titleOf) };
        });
      card.lines = [Math.floor(data.listened_seconds / 60) + ' minutos · ' + plays(data)];
      card.images = (data.top_artists || []).slice(0, 5).map(function (item) { return entry('artists', item); })
        .concat((data.top_tracks || []).slice(0, 5).map(function (item) { return entry('tracks', item); }));
    } else {
      card.title = userName ? 'El año de ' + userName : 'Mi año en música';
      card.big = String(data.year);
      card.images = (data.top_albums || []).slice(0, 3).map(function (item) { return entry('albums', item); });
    }
    return card;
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

  // Dos listas con una imagen por puesto; los artistas, en círculo.
  function paintSections(context, card, images, accent) {
    var next = 0;
    var y = 250;
    card.sections.forEach(function (section) {
      context.textAlign = 'left';
      context.font = '900 46px "Arial Black", Arial, sans-serif';
      context.fillStyle = accent;
      context.fillText(section.title, 90, y + 46);
      y += 70;
      section.names.forEach(function (name) {
        var image = images[next];
        next += 1;
        context.save();
        context.beginPath();
        if (section.kind === 'artists') context.arc(150, y + 60, 60, 0, Math.PI * 2);
        else context.rect(90, y, 120, 120);
        context.fillStyle = 'rgba(255, 255, 255, 0.16)';
        context.fill();
        if (image) {
          context.clip();
          context.drawImage(image, 90, y, 120, 120);
        }
        context.restore();
        context.font = '900 42px "Arial Black", Arial, sans-serif';
        context.fillStyle = '#ffffff';
        context.fillText(name, 245, y + 76, 750);
        y += 132;
      });
      y += 20;
    });
    context.textAlign = 'center';
    context.font = '900 40px "Arial Black", Arial, sans-serif';
    context.fillStyle = '#ffffff';
    context.fillText(card.lines[0], 540, 1790, 960);
  }

  function paint(canvas, card, images, theme) {
    var colors = COLORS[theme % COLORS.length];
    canvas.width = 1080;
    canvas.height = 1920;
    var context = canvas.getContext('2d');
    context.fillStyle = colors[0];
    context.fillRect(0, 0, 1080, 1920);
    context.globalAlpha = 0.35;
    context.fillStyle = colors[1];
    [[1010, 130, 300], [40, 1830, 260]].forEach(function (circle) {
      context.beginPath();
      context.arc(circle[0], circle[1], circle[2], 0, Math.PI * 2);
      context.fill();
    });
    context.globalAlpha = 1;
    context.textAlign = 'center';

    var y = 190;
    function write(text, size, color, gap) {
      context.font = '900 ' + size + 'px "Arial Black", Arial, sans-serif';
      context.fillStyle = color;
      y += size;
      context.fillText(text, 540, y, 960);
      y += gap;
    }

    write(card.title, 62, colors[1], 60);
    if (card.sections) {
      paintSections(context, card, images, colors[1]);
    } else {
      var shown = images.filter(Boolean);
      if (shown.length) {
        var size = shown.length === 1 ? 640 : 300;
        var left = 540 - (shown.length * size + (shown.length - 1) * 30) / 2;
        shown.forEach(function (image, position) {
          context.drawImage(image, left + position * (size + 30), y, size, size);
        });
        y += size + 60;
      }
      if (card.big) write(card.big, card.big.length > 8 ? 92 : 220, '#ffffff', 40);
      var step = card.lines.length > 8 ? 36 : 50;
      card.lines.forEach(function (line) { write(line, step, '#ffffff', step * 0.55); });
    }
    context.textAlign = 'center';
    context.font = '900 38px "Arial Black", Arial, sans-serif';
    context.fillStyle = colors[1];
    context.fillText('SONARIS WRAPPED', 540, 1860);
  }

  // coverUrl(kind, item) devuelve una promesa con la dirección de la portada.
  function download(card, theme, coverUrl, filename) {
    return Promise.all(card.images.map(function (image) {
      if (!coverUrl) return null;
      return coverUrl(image.kind, image.item).then(loadImage).catch(function () { return null; });
    })).then(function (images) {
      var canvas = document.createElement('canvas');
      paint(canvas, card, images, theme);
      if (canShareFiles() && canvas.toBlob) {
        return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); }).then(function (blob) {
          var file = new root.File([blob], filename, { type: 'image/png' });
          return root.navigator.share({ files: [file] }).catch(function () { /* Cancelado. */ });
        });
      }
      var link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
    });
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

  root.SonarisWrappedCard = { describe: describe, paint: paint, download: download };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedCard;
})(typeof globalThis !== 'undefined' ? globalThis : this);
