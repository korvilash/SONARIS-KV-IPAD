(function (root) {
  'use strict';
  var key = 'sonaris.audio.v1';
  var native = root.SonarisBridge;
  var frequencies = [32,64,125,250,500,1000,2000,4000,8000,16000];
  var presets = {
    'Plano': [0,0,0,0,0,0,0,0,0,0],
    'Graves potenciados': [5,5,4,2,0,0,0,0,0,0],
    'Graves profundos': [8,6,3,1,0,0,0,0,0,0],
    'Agudos potenciados': [0,0,0,0,0,0,1,3,5,5],
    'Voces': [-3,-2,-1,0,2,3,4,2,0,-1],
    'Pop': [-1,1,2,3,2,0,-1,1,2,3],
    'Rock': [4,3,2,-1,-2,0,2,3,4,4],
    'Hip-Hop': [6,5,3,2,-1,-1,1,2,3,1],
    'Reguetón': [4,6,4,0,-1,1,2,2,3,2],
    'Electrónica': [5,4,1,0,-2,1,0,2,4,5],
    'Jazz': [2,2,1,2,-1,-1,0,1,2,3],
    'Clásica': [3,2,2,1,-1,-1,0,2,3,3],
    'Acústica': [1,2,2,0,2,2,3,1,2,1]
  };
  function defaults() { return { seconds: 0, album: false, enabled: false, bands: presets.Plano.slice() }; }
  var state = defaults();
  try {
    var saved = JSON.parse(root.localStorage.getItem(key));
    if (saved && Array.isArray(saved.bands) && saved.bands.length === 10 &&
        saved.bands.every(function (n) { return Number.isInteger(n) && Math.abs(n) <= 12; }) &&
        Number.isInteger(saved.seconds) && saved.seconds >= 0 && saved.seconds <= 12) state = saved;
  } catch (ignore) {}
  function apply() {
    if (native && native.soundSettings) native.soundSettings(JSON.stringify(state));
    if (root.SonarisMix) root.SonarisMix.update();
  }
  function save() {
    try { root.localStorage.setItem(key, JSON.stringify(state)); } catch (ignore) {}
    apply();
  }
  function element(parent, tag, text) {
    var item = document.createElement(tag);
    if (text) item.textContent = text;
    parent.appendChild(item);
    return item;
  }
  function render(host, experimental) {
    host.textContent = '';
    host.className = 'sound-options';
    if (experimental) element(host, 'p', 'Funciones experimentales. Pueden afectar a la reproducción en segundo plano, con la pantalla bloqueada o mediante AirPlay.');
    if (!native) element(host, 'small', 'El preset Plano no modifica el sonido. Si el servidor no permite procesar el audio, se usará la reproducción normal.');
    else element(host, 'small', 'Las bandas disponibles dependen del dispositivo. El fundido requiere pistas que permitan avanzar.');
    function slider(parent, label, min, max, value, change) {
      var input = element(parent, 'input');
      input.type = 'range';
      input.min = min;
      input.max = max;
      input.value = value;
      input.setAttribute('aria-label', label);
      input.oninput = function () { change(+input.value); save(); };
    }
    function check(name, label) {
      var wrap = element(host, 'label');
      var input = element(wrap, 'input');
      input.type = 'checkbox';
      input.checked = state[name];
      input.onchange = function () { state[name] = input.checked; save(); };
      element(wrap, 'span', label);
      return input;
    }
    var fade = element(host, 'strong');
    function seconds(n) {
      state.seconds = n;
      fade.textContent = 'Crossfade · ' + (n ? n + ' s' : 'Desactivado');
    }
    seconds(state.seconds);
    slider(host, 'Crossfade en segundos', 0, 12, state.seconds, seconds);
    check('album', 'Evitar fundido dentro del mismo álbum');
    var equalizer = check('enabled', 'Ecualizador');
    var select = element(host, 'select');
    select.setAttribute('aria-label', 'Preset del ecualizador');
    Object.keys(presets).concat(['Personalizado']).forEach(function (name) { element(select, 'option', name); });
    select.value = Object.keys(presets).find(function (p) { return presets[p].join() === state.bands.join(); }) || 'Personalizado';
    select.onchange = function () {
      if (!presets[select.value]) return;
      state.enabled = true;
      state.bands = presets[select.value].slice();
      save();
      render(host, experimental);
      host.querySelector('select').focus();
    };
    var graph = element(host, 'canvas');
    graph.width = 600;
    graph.height = 100;
    function draw() {
      var ctx = graph.getContext('2d');
      ctx.clearRect(0,0,600,100);
      ctx.beginPath();
      state.bands.forEach(function (v,i) { ctx.lineTo(30 + i * 60, 50 - v * 3.8); });
      ctx.strokeStyle = '#86edbb';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    draw();
    var grid = element(host, 'div');
    frequencies.forEach(function (f,i) {
      var band = element(grid, 'label');
      var value = element(band, 'small', state.bands[i] + '');
      slider(band, f + ' Hz en dB', -12, 12, state.bands[i], function (n) {
        if (!state.enabled) {
          state.enabled = true;
          equalizer.checked = true;
        }
        value.textContent = n;
        state.bands[i] = n;
        select.value = 'Personalizado';
        draw();
      });
      element(band, 'small', f < 1000 ? String(f) : f / 1000 + 'k');
    });
    element(host, 'small', 'Frecuencias en Hz · Ganancia de −12 a +12 dB con compensación automática');
    var reset = element(host, 'button', 'Restablecer reproducción original');
    reset.type = 'button';
    reset.onclick = function () { state = defaults(); save(); render(host, experimental); };
  }
  root.SonarisSound = { render: render, get: function () { return state; } };
  apply();
}(window));
