(function (root) {
  'use strict';
  var worker = typeof document === 'undefined' && typeof importScripts === 'function';
  if (worker) {
    root.SonarisCode = {};
    importScripts('wave-rs.js?v=1', 'code-waves.js?v=1');
  }
  var scales = Array.from({ length: 43 }, function (_, i) {
    return Math.pow(1.02, (i % 2 ? 1 : -1) * Math.ceil(i / 2));
  });
  // Transformación proyectiva desde las coordenadas del símbolo a la imagen.
  function project(A, B, C, D) {
    var u = B.x - C.x,
      v = D.x - C.x,
      k = A.x - B.x + C.x - D.x;
    var m = B.y - C.y,
      n = D.y - C.y,
      l = A.y - B.y + C.y - D.y;
    var g = (k * n - v * l) / (u * n - v * m),
      h = (u * l - k * m) / (u * n - v * m);
    return function (a, b) {
      var d = 1 + g * a + h * b;
      return [
        (A.x * (1 - a - b) + B.x * (1 + g) * a + D.x * (1 + h) * b) / d,
        (A.y * (1 - a - b) + B.y * (1 + g) * a + D.y * (1 + h) * b) / d
      ];
    };
  }
  function decodeWave(frame) {
    var w = frame.width,
      h = frame.height,
      data = frame.data,
      m = w * h;
    var lum = new Uint8Array(m),
      seen = new Uint8Array(m),
      q = new Int32Array(m),
      marks = [];
    for (var i = 0; i < m; i++) lum[i] = (data[i * 4] + data[i * 4 + 1] * 2 + data[i * 4 + 2]) >> 2;
    // Localizar componentes casi cuadrados con distintos niveles de luz.
    for (var _i = 0, _a = [126, 72, 177]; _i < _a.length; _i++) {
      var t = _a[_i];
      var budget = 560;
      seen.fill(0);
      marks = [];
      for (var i = 0; i < m; i++) {
        if (seen[i] || lum[i] >= t) continue;
        var a = 0,
          b = 1,
          x0 = w,
          x1 = 0,
          y0 = h,
          y1 = 0,
          sx = 0,
          sy = 0;
        q[0] = i;
        seen[i] = 1;
        while (a < b) {
          var j = q[a++],
            x = j % w,
            y = (j / w) | 0;
          sx += x;
          sy += y;
          x0 = Math.min(x, x0);
          x1 = Math.max(x, x1);
          y0 = Math.min(y, y0);
          y1 = Math.max(y, y1);
          if (x > 0 && !seen[j - 1] && lum[j - 1] < t) {
            q[b++] = j - 1;
            seen[j - 1] = 1;
          }
          if (x + 1 < w && !seen[j + 1] && lum[j + 1] < t) {
            q[b++] = j + 1;
            seen[j + 1] = 1;
          }
          if (!seen[j - w] && lum[j - w] < t) {
            q[b++] = j - w;
            seen[j - w] = 1;
          }
          if (!seen[j + w] && lum[j + w] < t) {
            q[b++] = j + w;
            seen[j + w] = 1;
          }
        }
        var X = x1 - x0 + 1,
          Y = y1 - y0 + 1;
        if (b >= 10 && X / Y > 0.59 && X / Y < 1.7 && b / (X * Y) > 0.46 && b < m * 0.02)
          marks.push({ x: sx / b, y: sy / b, s: Math.sqrt(b) });
      }
      marks.sort(function (a, b) {
        return b.s - a.s;
      });
      marks = marks.slice(0, 45);
      var dist = function (a, b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
      };
      candidates: for (var _b = 0, _c = [false, true]; _b < _c.length; _b++) {
        var virtual = _c[_b];
        for (var _d = 0, marks_1 = marks; _d < marks_1.length; _d++) {
          var A = marks_1[_d];
          var near = marks.filter(function (e) {
            return e.s > A.s * 0.51 && e.s < A.s * 1.95;
          });
          for (var _e = 0, near_1 = near; _e < near_1.length; _e++) {
            var B = near_1[_e];
            var L = dist(A, B);
            if (L < 16 * A.s || L > 38 * A.s) continue;
            for (var _f = 0, near_2 = near; _f < near_2.length; _f++) {
              var D = near_2[_f];
              var S = dist(A, D);
              if (S / L < 0.136 || S / L > 0.39) continue;
              var dx = B.x - A.x,
                dy = B.y - A.y,
                ex = D.x - A.x,
                ey = D.y - A.y;
              var cross = dx * ey - dy * ex;
              if (Math.abs(cross) < 0.83 * L * S) continue;
              // Primero las cuatro marcas reales. Si falta una, extrapolar la esquina opuesta.
              for (
                var _g = 0,
                  _h = virtual
                    ? scales.map(function (k) {
                        return { x: B.x + k * ex, y: B.y + k * ey, virtual: true };
                      })
                    : near;
                _g < _h.length;
                _g++
              ) {
                var C = _h[_g];
                if (cross < 0 && !C.virtual) continue;
                if (
                  Math.hypot(C.x - B.x - ex, C.y - B.y - ey) > 0.65 * S ||
                  dist(B, C) < S * 0.58 ||
                  dist(B, C) > S * 1.6
                )
                  continue;
                var map = cross > 0 ? project(A, B, C, D) : project(D, C, B, A);
                for (var _j = 0, _k = C.virtual ? [false, true] : [false]; _j < _k.length; _j++) {
                  var reverse = _k[_j];
                  if (--budget < 0) break candidates;
                  var buf = new Int32Array(16);
                  var sample = function (i, y) {
                    var _a = map((50 + (reverse ? 31 - i : i) * 16) / 596, (74 + (reverse ? -y : y)) / 148),
                      x = _a[0],
                      z = _a[1];
                    return x >= 0 && x < w - 1 && z >= 0 && z < h - 1
                      ? lum[Math.round(x) + Math.round(z) * w]
                      : 255;
                  };
                  var errors = 0;
                  for (var i = 0; i < 32; i++) {
                    var n = 0;
                    if (sample(i, 0) >= t && ++errors > 7) break;
                    for (var _l = 0, _m = [-1, 1]; _l < _m.length; _l++) {
                      var sign = _m[_l];
                      var height = 0;
                      for (var _o = 0, _p = [31, 51, 71]; _o < _p.length; _o++) {
                        var d = _p[_o];
                        if (sample(i, sign * d) < t) height++;
                      }
                      n = 4 * n + height;
                    }
                    buf[i >> 1] |= n << (4 * (i % 2));
                  }
                  if (errors > 7) continue;
                  try {
                    root.SonarisWaveDecoder.decode(buf, 6);
                    if (
                      root.SonarisCode.waves.check(buf) === 256 * buf[8] + buf[9] &&
                      buf[0] >= 16 &&
                      buf[0] <= 19
                    )
                      return Array.prototype.map
                        .call(buf.slice(0, 8), function (n) {
                          return ('0' + n.toString(16)).slice(-2);
                        })
                        .join('');
                  } catch (e) {}
                }
              }
            }
          }
        }
      }
    }
    return null;
  }
  root.SonarisCode.waves.decode = decodeWave;
  if (worker)
    root.onmessage = function (event) {
      root.postMessage(decodeWave(event.data));
    };
})(self);
