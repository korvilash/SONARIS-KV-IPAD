// Cada fuente conserva su propio reloj. Solo la canción principal emite eventos del reproductor.
(function (root) {
  'use strict';
  var ctx, main, incoming, interval, blocked = false;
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
  function cancel() {
    clearInterval(interval);
    if (main) main.gain.gain.value = 1;
    var old = incoming;
    incoming = null;
    dispose(old);
  }
  function resume() {
    if (ctx && ctx.state !== 'running') ctx.resume().catch(function () {});
  }
  function prepare(audio, track, swap, eligible) {
    if (incoming && incoming.id === track.id && main.audio.ended && incoming.audio.currentTime > 0 &&
        !incoming.audio.paused && !incoming.audio.error && eligible) {
      var previous = main;
      main = incoming;
      main.audio.onerror = null;
      incoming = null;
      swap(main.audio);
      dispose(previous);
      cancel();
      return main.audio.currentTime;
    }
    cancel();
    var enabled = !blocked && eligible && (settings().enabled || settings().seconds);
    if (enabled && !main) {
      try {
        if (!ctx) ctx = new (root.AudioContext || root.webkitAudioContext)();
        resume();
        if (ctx.state === 'running') {
          main = create(audio);
          audio.crossOrigin = 'anonymous';
        }
      } catch (ignore) { blocked = true; }
    } else if (!enabled && main) {
      swap(document.createElement('audio'));
      dispose(main);
      main = null;
    }
    return 0;
  }
  function tick(audio, track, next, address) {
    if (!main || audio !== main.audio || audio.ended) return;
    if (!next || !settings().seconds || (settings().album && track.albumId && track.albumId === next.albumId) ||
        audio.seeking || audio.paused || ctx.state !== 'running') return cancel();
    if (incoming && incoming.id !== next.id) cancel();
    var remaining = audio.duration - audio.currentTime;
    var seconds = Math.min(settings().seconds, audio.duration / 2, (Number(next.duration) || 24) / 2);
    if (!(remaining > 0 && remaining <= seconds + 3) || incoming || main.failed === next.id) return;
    try {
      var other = document.createElement('audio');
      var deck = incoming = create(other);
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
        if (audio.ended) return cancel();
        var left = audio.duration - audio.currentTime;
        if (audio.paused || audio.seeking || audio.readyState < 3 || left > seconds + 4) return cancel();
        if (left > seconds) return;
        if (!deck.started) {
          if (left < .25) return cancel();
          deck.started = true;
          other.play().catch(abort);
        }
        if (other.ended) return abort();
        other.volume = audio.volume;
        other.muted = audio.muted;
        var mix = other.readyState >= 3 && other.currentTime > 0 ?
          other.currentTime / (other.currentTime + Math.max(0, left)) : 0;
        main.gain.gain.value = 1 - mix;
        deck.gain.gain.value = mix;
      }, 40);
    } catch (ignore) { cancel(); }
  }
  root.SonarisMix = {
    prepare: prepare, tick: tick, cancel: cancel, resume: resume,
    fallback: function () {
      if (!main || blocked) return false;
      blocked = true;
      cancel();
      return true;
    },
    update: function () {
      blocked = false;
      cancel();
      if (main) tune(main);
      if (settings().enabled || settings().seconds) {
        try {
          if (!ctx) ctx = new (root.AudioContext || root.webkitAudioContext)();
          resume();
        } catch (ignore) { blocked = true; }
      }
    }
  };
  document.addEventListener('pointerdown', function () {
    if (!ctx && (settings().enabled || settings().seconds)) root.SonarisMix.update();
    else resume();
  });
}(window));
