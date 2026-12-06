// Conclusiones del Wrapped a partir de sus cifras.
(function (root) {
  'use strict';

  var DAY_PARTS = [
    { key: 'madrugada', label: 'Madrugada', from: 0 },
    { key: 'manana', label: 'Mañana', from: 6 },
    { key: 'tarde', label: 'Tarde', from: 12 },
    { key: 'noche', label: 'Noche', from: 18 }
  ];

  // El servidor cuenta por hora UTC; se pasa a la hora local.
  function dayParts(hours, offsetHours) {
    var totals = [0, 0, 0, 0];
    hours.forEach(function (count, hour) {
      var local = ((hour + Math.round(offsetHours)) % 24 + 24) % 24;
      totals[Math.floor(local / 6)] += count;
    });
    var sum = totals.reduce(function (a, b) { return a + b; }, 0) || 1;
    return DAY_PARTS.map(function (part, index) {
      return { key: part.key, label: part.label, count: totals[index], share: totals[index] / sum };
    });
  }

  function personality(data, offsetHours) {
    var plays = data.listen_count || 1;
    var topShare = data.top_artists && data.top_artists[0] ? data.top_artists[0].listen_count / plays : 0;
    var night = data.hours ? dayParts(data.hours, offsetHours)[0].share : 0;
    if (night > 0.25) {
      return { name: 'Búho nocturno', emoji: '🌙', why: 'Gran parte de tu música suena de madrugada.' };
    }
    if (topShare > 0.3) {
      return { name: 'Fan incondicional', emoji: '💘', why: 'Cuando alguien te gusta, no lo sueltas.' };
    }
    if ((data.longest_streak || 0) >= 30) {
      return { name: 'Imparable', emoji: '🔥', why: 'Semanas enteras sin un solo día de silencio.' };
    }
    if (data.unique && data.unique.tracks / plays > 0.7) {
      return { name: 'Explorador', emoji: '🧭', why: 'Casi nunca repites: siempre buscas algo nuevo.' };
    }
    return { name: 'Equilibrista', emoji: '🎛️', why: 'Repites tus favoritas sin dejar de descubrir.' };
  }

  // details: [{ genre, year, listen_count }] de las canciones más escuchadas.
  function genres(details) {
    var totals = {};
    var sum = 0;
    (details || []).forEach(function (item) {
      if (!item.genre) return;
      totals[item.genre] = (totals[item.genre] || 0) + item.listen_count;
      sum += item.listen_count;
    });
    return Object.keys(totals).map(function (name) {
      return { name: name, share: totals[name] / sum };
    }).sort(function (a, b) { return b.share - a.share; }).slice(0, 5);
  }

  // Año medio de lanzamiento, ponderado por escuchas, y la «edad» que resulta.
  function musicAge(details, currentYear) {
    var weighted = 0;
    var sum = 0;
    (details || []).forEach(function (item) {
      if (!(item.year > 1900)) return;
      weighted += item.year * item.listen_count;
      sum += item.listen_count;
    });
    if (!sum) return null;
    var year = Math.round(weighted / sum);
    return { year: year, age: Math.max(0, currentYear - year), decade: Math.floor(year / 10) * 10 };
  }

  // Dos verdades y una mentira.
  function twoTruths(data, monthNames) {
    if (!data.unique || !data.top_artists || data.top_artists.length < 2) return null;
    var best = data.monthly.reduce(function (top, month) {
      return !top || month.listen_count > top.listen_count ? month : top;
    }, null);
    var statements = [
      { text: 'Escuchaste ' + data.unique.artists + ' artistas distintos',
        lie: 'Escuchaste ' + (data.unique.artists * 3 + 7) + ' artistas distintos' },
      { text: 'Tu artista número uno fue ' + data.top_artists[0].name,
        lie: 'Tu artista número uno fue ' + data.top_artists[1].name },
      { text: 'Tu mes más musical fue ' + monthNames[best.month - 1].toLowerCase(),
        lie: 'Tu mes más musical fue ' + monthNames[(best.month + 5) % 12].toLowerCase() }
    ];
    var liar = (data.listen_count + data.year) % 3;
    return statements.map(function (statement, index) {
      return { text: index === liar ? statement.lie : statement.text, lie: index === liar };
    });
  }

  root.SonarisWrappedInsights = {
    dayParts: dayParts,
    personality: personality,
    genres: genres,
    musicAge: musicAge,
    twoTruths: twoTruths
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedInsights;
})(typeof globalThis !== 'undefined' ? globalThis : this);
