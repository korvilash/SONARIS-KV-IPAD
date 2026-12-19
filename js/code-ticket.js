// Entrada inmersiva. La misma tarjeta se muestra y se exporta sin botones ni URLs de portada.
(function (root) {
  'use strict';
  function image(url) {
    return new Promise(function (resolve) {
      if (!url) return resolve(null);
      var img = new Image();
      img.crossOrigin = 'anonymous';
      var timer = setTimeout(function () { resolve(null); }, 4500);
      img.onload = function () { clearTimeout(timer); resolve(img); };
      img.onerror = function () { clearTimeout(timer); resolve(null); };
      img.src = url;
    });
  }

  function paint(canvas, text, kind, item, portrait, cover, logo, waveId) {
    var w = canvas.width = portrait ? 1080 : 1920;
    var h = canvas.height = portrait ? (waveId ? 1510 : 1880) : 1080;
    var cw = portrait ? w : 960;
    var ch = portrait ? 1050 : h;
    var ctx = canvas.getContext('2d');
    var title = item.title || item.name || root.SonarisCode.labels[kind];
    var subtitle = (kind === 's' || kind === 'a') && item.artist || '';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', root.SonarisCode.labels[kind] + ' · ' + title + ' ' + subtitle + '. Escanea con Sonaris.');
    function dot(x, y, radius, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    function label(value, x, y, size, color, width) {
      ctx.font = 'bold ' + size + 'px Arial, sans-serif';
      while (size > 38 && ctx.measureText(value).width > width) {
        size -= 3;
        ctx.font = 'bold ' + size + 'px Arial, sans-serif';
      }
      var chars = Array.from(value).slice(0, 100);
      if (ctx.measureText(value).width > width) {
        while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop();
        value = chars.join('') + '…';
      }
      ctx.fillStyle = color;
      ctx.fillText(value, x, y);
    }
    function wave(x, y, length, count) {
      ctx.fillStyle = '#d65422';
      for (var i = 0; i < count; i++) {
        var height = 10 + Math.abs(Math.sin(i * 0.41) * Math.cos(i * 0.13)) * (90 + 44 * Math.sin(i * 2));
        ctx.fillRect(x + i * length / count, y - height / 2, length / count * 0.54, height);
      }
    }
    ctx.fillStyle = '#fff1d9';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, cw, ch);
    ctx.clip();
    ctx.fillStyle = '#78311e';
    ctx.fillRect(0, 0, cw, ch);
    if (cover) {
      var scale = Math.max(cw / cover.width, ch / cover.height);
      var iw = cover.width * scale, ih = cover.height * scale;
      ctx.drawImage(cover, (cw - iw) / 2, (ch - ih) / 2, iw, ih);
    } else {
      dot(cw / 2, 458, 276, '#1b1411');
      dot(cw / 2, 458, 100, '#ff7039');
      dot(cw / 2, 458, 22, '#fff1d9');
    }
    var shade = ctx.createLinearGradient(0, 0, 0, ch);
    shade.addColorStop(0, 'rgba(0,0,0,.68)');
    shade.addColorStop(0.3, 'transparent');
    shade.addColorStop(0.49, 'transparent');
    shade.addColorStop(0.74, 'rgba(0,0,0,.72)');
    shade.addColorStop(1, '#180c06');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, cw, ch);
    if (logo) ctx.drawImage(logo, 58, 52, 80, 80);
    label(waveId ? 'Sonaris Waves' : 'Sonaris Codes', logo ? 158 : 62, 109, 49, 'white', 650);
    dot(98, ch - 292, 36, '#f2dcbc');
    dot(98, ch - 292, 34, '#151515');
    dot(98, ch - 292, 13, '#ff733a');
    dot(98, ch - 292, 4, '#fff');
    label(root.SonarisCode.labels[kind].toUpperCase(), 154, ch - 279, 36, '#fff1d9', 600);
    label(title, 62, ch - 157, 105, 'white', cw - 124);
    label(subtitle, 64, ch - 71, 48, '#fff1d9', cw - 128);
    ctx.restore();

    var cx = portrait ? 540 : 1440, cy = portrait ? 1400 : 432;
    if (!waveId && portrait) {
      wave(18, cy, 190, 18);
      wave(875, cy, 190, 18);
    } else if (!waveId) wave(1080, 978, 720, 74);
    ctx.setLineDash([14, 12]);
    ctx.strokeStyle = '#af9078';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(portrait ? 0 : cw, portrait ? ch : 0);
    ctx.lineTo(portrait ? w : cw, portrait ? ch : h);
    ctx.stroke();
    ctx.globalCompositeOperation = 'destination-out';
    dot(portrait ? 0 : cw, portrait ? ch : 0, 38, 'black');
    dot(portrait ? w : cw, portrait ? ch : h, 38, 'black');
    ctx.globalCompositeOperation = 'source-over';

    if (waveId) {
      var width = portrait ? 1020 : 940;
      root.SonarisCode.waves.draw(ctx, waveId, cx - width / 2, portrait ? 1082 : 326, width);
      ctx.textAlign = 'center';
      label('Escanea con Sonaris', cx, portrait ? 1460 : 724, 44, '#281e15', 840);
      return;
    }
    // Módulos enteros y cuatro módulos blancos libres a cada lado.
    var qr = root.qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    var n = qr.getModuleCount();
    var unit = Math.floor((portrait ? 650 : 768) / (n + 8));
    var side = unit * (n + 8);
    var left = Math.round(cx - side / 2), top = Math.round(cy - side / 2);
    ctx.fillStyle = 'white';
    ctx.fillRect(left, top, side, side);
    ctx.fillStyle = '#000';
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(left + (4 + c) * unit, top + (4 + r) * unit, unit, unit);
      }
    }
    ctx.textAlign = 'center';
    label('Escanea con Sonaris', cx, portrait ? 1810 : 890, 44, '#281e15', 840);
  }

  root.SonarisCode.ticket = function (api, kind, item, text, portrait) {
    var first = kind === 'p' && item.entry && item.entry[0];
    var id = item.coverArt || (kind === 'a' ? item.id : item.albumId) ||
      (first && (first.coverArt || first.albumId));
    var icon = document.querySelector('img[src$="sonaris-logo.png"], img[src$="icon-192.png"]');
    var url = id ? api.coverUrl(id, 1080) : null;
    if (!url && kind === 'r' && /^https:\/\//i.test(item.artistImageUrl)) url = item.artistImageUrl;
    return Promise.all([image(url), image(icon && icon.src)]).then(function (images) {
      var canvas = document.createElement('canvas');
      canvas.setWave = function (id) {
        paint(canvas, text, kind, item, portrait, images[0], images[1], id);
      };
      canvas.setWave(null);
      return canvas;
    });
  };
})(window);
