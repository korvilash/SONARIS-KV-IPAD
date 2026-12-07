(function (root) {
  'use strict';

  // Temporizador de apagado. La referencia es una hora absoluta, no una cuenta de
  // setInterval: iOS puede suspender la página y los temporizadores se retrasan.
  // Mientras suena audio Safari sigue entregando «timeupdate», que es donde el
  // reproductor llama a check(); si la página estuvo suspendida, el vencimiento
  // se aplica en cuanto vuelve a ejecutarse.

  var STORAGE_KEY = 'sonaris-kv.ipad.sleep.v1';
  var MAX_MINUTES = 12 * 60;

  function create(options) {
    options = options || {};
    var now = options.now || function () { return Date.now(); };
    var storage = options.storage === undefined ? root.localStorage : options.storage;
    var schedule = options.setTimeout || function (callback, delay) { return root.setTimeout(callback, delay); };
    var unschedule = options.clearTimeout || function (id) { root.clearTimeout(id); };
    var player = options.player;
    var listeners = [];
    var deadline = 0;
    var endOfTrack = false;
    var timer = null;
    var lastFired = 0;
    var shownSecond = 0;

    function state() {
      return {
        active: Boolean(deadline) || endOfTrack,
        endOfTrack: endOfTrack,
        deadline: deadline,
        remainingMs: deadline ? Math.max(0, deadline - now()) : 0,
        firedAt: lastFired
      };
    }

    function emit() {
      var current = state();
      listeners.slice().forEach(function (listener) { listener(current); });
    }

    function persist() {
      if (!storage) return;
      try {
        if (deadline) storage.setItem(STORAGE_KEY, String(deadline));
        else storage.removeItem(STORAGE_KEY);
      } catch (error) { /* Sin almacenamiento solo se pierde al recargar. */ }
    }

    function clear() {
      if (timer !== null) unschedule(timer);
      timer = null;
      deadline = 0;
      endOfTrack = false;
      persist();
    }

    function arm() {
      if (timer !== null) unschedule(timer);
      timer = deadline ? schedule(function () { timer = null; check(); }, Math.max(0, deadline - now())) : null;
    }

    function expired() { return Boolean(deadline) && now() >= deadline; }

    function fire() {
      clear();
      lastFired = now();
      if (player) player.pause();
      emit();
    }

    // true si el temporizador ha vencido y la reproducción debe quedar parada.
    function check() {
      if (!expired()) {
        // check() llega varias veces por segundo: solo se actúa si cambia el reloj.
        if (deadline) {
          var second = Math.ceil((deadline - now()) / 1000);
          if (second !== shownSecond) { shownSecond = second; arm(); emit(); }
        }
        return false;
      }
      if (player && player.isPlaying()) fire();
      else { clear(); emit(); }
      return true;
    }

    function start(minutes) {
      var value = Math.round(Number(minutes));
      if (!isFinite(value) || value < 1 || value > MAX_MINUTES) return false;
      clear();
      deadline = now() + value * 60000;
      persist();
      arm();
      emit();
      return true;
    }

    function startEndOfTrack() {
      clear();
      endOfTrack = true;
      emit();
    }

    function cancel() {
      clear();
      emit();
    }

    // Antes de pasar de canción: true = no continuar.
    function trackEnded() {
      if (!endOfTrack && !expired()) return false;
      fire();
      return true;
    }

    // Quien pulsa reproducir después del plazo quiere oír música: no se le corta.
    function userPlay() {
      if (expired()) { clear(); emit(); }
    }

    if (storage) {
      try {
        var saved = Number(storage.getItem(STORAGE_KEY));
        if (saved > now()) { deadline = saved; arm(); }
        else if (saved) storage.removeItem(STORAGE_KEY);
      } catch (error) { /* Opcional. */ }
    }

    return {
      MAX_MINUTES: MAX_MINUTES,
      start: start,
      startEndOfTrack: startEndOfTrack,
      cancel: cancel,
      check: check,
      trackEnded: trackEnded,
      userPlay: userPlay,
      getState: state,
      subscribe: function (listener) { listeners.push(listener); listener(state()); }
    };
  }

  function format(milliseconds) {
    var total = Math.max(0, Math.ceil(milliseconds / 1000));
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor(total / 60) % 60;
    var seconds = ('0' + (total % 60)).slice(-2);
    return hours ? hours + ':' + ('0' + minutes).slice(-2) + ':' + seconds : minutes + ':' + seconds;
  }

  var api = { create: create, format: format };
  root.SonarisSleepTimer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
