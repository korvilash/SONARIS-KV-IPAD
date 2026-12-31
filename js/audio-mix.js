// Cada fuente conserva su propio reloj. Solo la canción principal emite eventos del reproductor.
(function (root) {
  'use strict';
  var ctx, main, incoming, interval, blocked = false;
  var spare, candidate, allowed, priming;
  function settings() { return root.SonarisSound.get(); }
  function tune(deck) {
    var values = settings().enabled ? settings().bands : [];
    deck.filters.forEach(function (filter, i) {
      filter.gain.setTargetAtTime(values[i] || 0, ctx.currentTime, .02);
    });
    deck.trim.gain.setTargetAtTime(Math.pow(10, -Math.max.apply(null, [0].concat(values)) / 20), ctx.currentTime, .02);
  }
  function create(audio) {
    var trim = ctx.createGain();
    var gain = ctx.createGain();
    var last = trim;
    var filters = [32,64,125,250,500,1000,2000,4000,8000,16000].map(function (hz) {
      var filter = ctx.createBiquadFilter();
      filter.type = 'peaking';
      filter.frequency.value = Math.min(hz, ctx.sampleRate / 2);
      filter.Q.value = 1.4;
      last.connect(filter);
      last = filter;
      return filter;
    });
    last.connect(gain);
    gain.connect(ctx.destination);
    var source = ctx.createMediaElementSource(audio);
    source.connect(trim);
    var deck = { audio: audio, source: source, trim: trim, gain: gain, filters: filters };
    tune(deck);
    return deck;
  }
  function dispose(deck) {
    if (!deck) return;
    deck.audio.pause();
    deck.audio.removeAttribute('src');
    deck.audio.load();
    deck.source.disconnect();
    deck.gain.disconnect();
  }
  // Conservar los dos elementos autorizados por el gesto, sin acumular fuentes.
  function recycle(deck) {
    if (!deck) return;
    if (spare || blocked || !settings().seconds || deck.audio.error) return dispose(deck);
    deck.audio.onerror = null;
    deck.audio.pause();
    deck.audio.removeAttribute('src');
    deck.audio.load();
    deck.started = false;
    deck.held = false;
    deck.failed = null;
    spare = deck;
  }
  function attach() {
    if (!candidate || main || blocked || !ctx || ctx.state !== 'running' ||
        !(settings().seconds || settings().enabled) || (allowed && !allowed())) return;
    try {
      // Un stream remoto iniciado sin CORS quedaría mudo al conectarlo.
      if (!candidate.crossOrigin && candidate.currentSrc && /^https?:/.test(candidate.currentSrc) &&
          new URL(candidate.currentSrc).origin !== root.location.origin) {
        candidate = null;
        if (root.SonarisShell) root.SonarisShell.toast('Los efectos se aplicarán en la siguiente canción');
        return;
      }
      main = create(candidate);
    } catch (ignore) { blocked = true; }
  }
  function unlock() {
    if (blocked || !(settings().seconds || settings().enabled)) return;
    try {
      if (!ctx) {
        ctx = new (root.AudioContext || root.webkitAudioContext)();
        ctx.onstatechange = attach;
      }
      resume();
      attach();
    } catch (ignore) { blocked = true; }
  }
  function gesture() {
    unlock();
    if (!ctx || blocked || !settings().seconds || incoming || spare || priming) return;
    // Autorizar el segundo elemento durante el toque con 10 ms de silencio PCM.
    var a = document.createElement('audio');
    priming = a;
    a.crossOrigin = 'anonymous';
    a.src = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';
    a.play().then(function () {
      a.pause();
      if (!blocked && settings().seconds && !spare && !incoming) recycle(create(a));
    }).catch(function () {}).then(function () { priming = null; });
  }
  function cancel() {
    clearInterval(interval);
    if (main) main.gain.gain.value = 1;
    var old = incoming;
    incoming = null;
    recycle(old);
  }
  // Una interrupción puede preceder a ended. Conservar la fuente y su reloj.
  function hold() {
    if (!incoming || !incoming.started) return;
    if (!incoming.audio.paused) incoming.audio.pause();
    incoming.held = true;
  }
  function resume() {
    if (ctx && ctx.state !== 'running') ctx.resume().then(attach).catch(function () {});
  }
  function prepare(audio, track, swap, eligible, earlyHandoff) {
    candidate = eligible ? audio : null;
    if (incoming && incoming.id === track.id && (main.audio.ended || earlyHandoff) && incoming.audio.currentTime > 0 &&
        !incoming.audio.ended && !incoming.audio.error && eligible) {
      var previous = main;
      main = incoming;
      main.audio.onerror = null;
      incoming = null;
      swap(main.audio);
      candidate = main.audio;
      recycle(previous);
      cancel();
      resume();
      return main.audio.currentTime;
    }
    cancel();
    var enabled = !blocked && eligible && (settings().enabled || settings().seconds);
    if (enabled && !main) {
      audio.crossOrigin = 'anonymous';
      unlock();
    } else if (enabled) {
      resume();
    } else if (main) {
      var fresh = document.createElement('audio');
      candidate = eligible ? fresh : null;
      swap(fresh);
      dispose(main);
      main = null;
    }
    return 0;
  }
  function tick(audio, track, next, address, duration) {
    if (!main || audio !== main.audio || audio.ended) return;
    if (!next || !settings().seconds || (settings().album && track.albumId && track.albumId === next.albumId) ||
        audio.seeking) return cancel();
    if (audio.paused) return hold();
    if (ctx.state !== 'running') {
      if (incoming && incoming.started) hold();
      return;
    }
    if (incoming && incoming.id !== next.id) cancel();
    duration = duration > 0 && isFinite(duration) ? duration : audio.duration;
    var remaining = duration - audio.currentTime;
    var seconds = Math.min(settings().seconds, duration / 2, (Number(next.duration) || 24) / 2);
    if (!(remaining > 0 && remaining <= seconds + 3) || incoming || main.failed === next.id) return;
    try {
      var deck = incoming = spare || create(document.createElement('audio'));
      spare = null;
      var other = deck.audio;
      tune(deck);
      deck.id = next.id;
      deck.gain.gain.value = 0;
      other.crossOrigin = 'anonymous';
      other.volume = audio.volume;
      other.muted = audio.muted;
      other.preload = 'auto';
      other.src = address(next);
      function abort() {
        if (incoming === deck) { main.failed = next.id; cancel(); }
      }
      other.onerror = abort;
      interval = setInterval(function () {
        if (incoming !== deck) return;
        if (audio.ended) { clearInterval(interval); return; }
        var left = duration - audio.currentTime;
        if (audio.seeking || left > seconds + 4) return cancel();
        if (audio.paused || audio.readyState < 3 || ctx.state !== 'running') return hold();
        if (deck.held) {
          deck.held = false;
          // Si Safari rechaza el segundo play, conservarlo para el relevo.
          other.play().catch(function () {});
        }
        if (left > seconds) return;
        if (!deck.started) {
          if (left < .25) return cancel();
          deck.started = true;
          other.play().catch(abort);
        }
        if (other.ended) return abort();
        other.volume = audio.volume;
        other.muted = audio.muted;
        var mix = !other.paused && other.readyState >= 3 && other.currentTime > 0 ?
          other.currentTime / (other.currentTime + Math.max(0, left)) : 0;
        main.gain.gain.value = 1 - mix;
        deck.gain.gain.value = mix;
      }, 40);
    } catch (ignore) { cancel(); }
  }
  root.SonarisMix = {
    bind: function (check) { allowed = check; },
    prepare: prepare, tick: tick, cancel: cancel, hold: hold, resume: resume,
    fallback: function () {
      if (!main || blocked) return false;
      blocked = true;
      cancel();
      return true;
    },
    update: function () {
      blocked = false;
      if (!settings().seconds) {
        cancel();
        dispose(spare);
        spare = null;
      }
      if (main) tune(main);
      if (incoming) tune(incoming);
      gesture();
    }
  };
  document.addEventListener('click', gesture, true);
  document.addEventListener('touchend', gesture, true);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && main) resume();
  });
}(window));
