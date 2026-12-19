// Cada edición conserva su paleta aunque se abra años después.
(function (root) {
  'use strict';

  // Fondo superior, centro, base, luces, acento y sombra del año.
  var editions = [
    ['391078', '190b38', '100825', 'ff5c7a', '7c5cff', 'd7ff5f', 'c23e49'],
    ['ad3912', '551228', '300c1a', 'ff9041', 'ff505a', 'ffdf65', 'e56724'],
    ['003d83', '052047', '02162d', '0ad8e7', '226afd', '7affef', '0087bd'],
    ['035c42', '042f29', '051e17', '45ecaf', '14834b', 'ffe285', '18855f'],
    ['843c71', '421e4a', '291739', 'ff96c6', 'b993ff', 'ffd3e7', 'd65d97'],
    ['450c10', '15090b', '070507', 'ff3425', '9b361c', 'ffb47b', 'bd3923']
  ];

  // Tono en grados. Mantener el fondo oscuro y las letras claras.
  function color(hue, low, high) {
    return [0, 4, 2].map(function (offset) {
      var k = (hue / 60 + offset + 6) % 6;
      var value = low + (high - low) * Math.max(0, Math.min(1, Math.abs(k - 3) - 1));
      return ('0' + Math.round(value).toString(16)).slice(-2);
    }).join('');
  }

  function rgb(hex) {
    return [0, 2, 4].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); }).join(',');
  }

  function theme(year) {
    var index = (Number(year) || 2026) - 2026;
    var palette = editions[index];
    if (!palette) {
      // El ángulo áureo separa años consecutivos. La segunda luz varía por separado.
      var hue = (195 + (index - 6) * 137.507764) % 360;
      var other = hue + 35 + (Math.abs(index) * 47 % 95);
      palette = [color(hue, 11, 86 + Math.abs(index) % 29), color(hue + 12, 8, 44), color(other, 6, 30),
        color(hue, 82, 244), color(other, 50, 212), color(other + 145, 164, 255), color(hue, 37, 166)];
    }
    return { top: '#' + palette[0], middle: '#' + palette[1], bottom: '#' + palette[2],
      primary: rgb(palette[3]), secondary: rgb(palette[4]), accent: rgb(palette[5]), shadow: '#' + palette[6] };
  }

  root.SonarisWrappedTheme = theme;
  if (typeof module !== 'undefined' && module.exports) module.exports = theme;
})(typeof globalThis !== 'undefined' ? globalThis : this);
