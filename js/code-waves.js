// Sonaris Waves v1: 8 bytes de referencia, 2 de control y 6 de paridad.
// El enlace original sigue siendo la alternativa al escaneo.
(function (root) {
  'use strict';
  var code = root.SonarisCode;
  function check(bytes) {
    var c = 65535;
    for (var j = 0; j < 8; j++) {
      c ^= bytes[j] << 8;
      for (var i = 0; i < 8; i++) c = ((c << 1) ^ ((c & 32768) ? 4129 : 0)) & 65535;
    }
    return c;
  }
  function draw(ctx, id, left, top, width) {
    var bytes = new Int32Array(16);
    for (var i = 0; i < 8; i++) bytes[i] = parseInt(id.slice(2 * i, 2 * i + 2), 16);
    var crc = check(bytes);
    bytes[8] = crc >> 8;
    bytes[9] = crc & 255;
    root.SonarisWaveEncoder.encode(bytes, 6);
    ctx.save();
    ctx.setLineDash([]);
    ctx.translate(left, top);
    ctx.scale(width / 660, width / 660);
    ctx.fillStyle = '#fff3dd';
    ctx.fillRect(0, 0, 660, 212);
    ctx.fillStyle = ctx.strokeStyle = '#1b110d';
    [32, 628].forEach(function (x) {
      [32, 180].forEach(function (y) {
        ctx.fillRect(x - 12, y - 12, 24, 24);
      });
    });
    ctx.lineWidth = 10.6;
    ctx.lineCap = 'round';
    for (var j = 0; j < 32; j++) {
      var n = (bytes[j >> 1] >> ((j % 2) * 4)) & 15;
      ctx.beginPath();
      ctx.moveTo(82 + 16 * j, 90 - 20 * (n >> 2));
      ctx.lineTo(82 + 16 * j, 122 + 20 * (n & 3));
      ctx.stroke();
    }
    ctx.restore();
  }

  function exchange(payload) {
    var listen = root.SonarisListen;
    if (!listen || !listen.waves || !listen.isConfigured()) {
      return Promise.reject(new Error('Conecta Sonaris Listen para usar las ondas o utiliza el QR.'));
    }
    return listen.waves(payload).catch(function (error) {
      if (error.status === 404) throw new Error('Onda desconocida o de otra biblioteca. Comprueba la versión de Listen o usa el QR.');
      throw new Error('No se pudo consultar Sonaris Listen. Usa el QR o inténtalo de nuevo.');
    });
  }

  function issue(link, kind) {
    var timer;
    return new Promise(function (resolve) {
      timer = setTimeout(function () { resolve(null); }, 4000);
      exchange({ link: link }).then(function (response) {
        var id = response && response.code;
        resolve(typeof id === 'string' && /^1[0-3][a-f0-9]{14}$/.test(id) &&
          Number(id[1]) === 'sapr'.indexOf(kind) ? id : null);
      }).catch(function () { resolve(null); });
    }).finally(function () { clearTimeout(timer); });
  }

  code.waves = { issue: issue, draw: draw, check: check, resolve: function (id) {
    return exchange({ code: id }).then(function (response) {
      if (!response || typeof response.link !== 'string' || response.link.split('/')[4] !== 'sapr'[Number(id[1])]) {
        throw new Error('Referencia de Sonaris Waves no válida.');
      }
      return response.link;
    });
  } };
})(self);
