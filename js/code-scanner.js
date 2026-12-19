(function (root) {
  'use strict';
  var code = root.SonarisCode, ui = code.ui;
  var decoder;
  function ready() {
    if (!decoder) decoder = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = document.getElementById('code-decoder').href;
      script.onload = resolve;
      script.onerror = function () { decoder = null; reject(new Error()); };
      document.head.appendChild(script);
    });
    return decoder;
  }

  code.actions = function (page, value, canvas) {
    var bar = ui.element('div', page.body);
    bar.className = 'code-actions';
    var card = root.SonarisWrappedCard;
    function exportImage(method) {
      return function () {
        try {
          card[method](canvas, 'Sonaris-Code.png').catch(failed);
        } catch (error) { failed(); }
      };
    }
    function failed() { page.status.textContent = 'No se pudo compartir o guardar la imagen.'; }
    if (card.canShare()) ui.button(bar, 'Compartir', exportImage('share'));
    ui.button(bar, 'Guardar', exportImage('download'));
    var field = ui.element('input', page.body);
    field.readOnly = true;
    field.value = value;
    field.hidden = true;
    field.setAttribute('aria-label', 'Enlace Sonaris');
    function manual() {
      field.hidden = false;
      field.focus();
      field.select();
      page.status.textContent = 'Selecciona y copia el enlace.';
    }
    ui.button(bar, 'Copiar enlace', function () {
      if (!navigator.clipboard || !navigator.clipboard.writeText) return manual();
      navigator.clipboard.writeText(value).then(function () {
        page.status.textContent = 'Enlace copiado';
      }, manual);
    });
  };

  function release(stream) {
    if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
  }

  function camera(page, video, accept) {
    var stopped = false, timer, stream, worker, pending = false;
    try {
      worker = new Worker(document.getElementById('wave-reader').src);
      worker.onmessage = function (event) {
        pending = false;
        if (stopped || !page.current()) return;
        if (event.data) accept(null, event.data);
        else timer = setTimeout(frame, 155);
      };
      worker.onerror = function () {
        if (worker) worker.terminate();
        worker = null;
        if (!stopped && pending) {
          clearTimeout(timer);
          timer = setTimeout(frame, 155);
        }
      };
    } catch (error) { worker = null; }
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    function stop() {
      stopped = true;
      if (worker) worker.terminate();
      clearTimeout(timer);
      release(stream);
      video.pause();
      video.srcObject = null;
      video.hidden = true;
      video.removeAttribute('data-camera');
    }
    page.stop = stop;
    function failed() {
      stop();
      if (page.current()) page.status.textContent = 'Cámara no disponible. Revisa el permiso o pega un enlace.';
    }
    function frame() {
      if (stopped || !page.current() || document.hidden) return stop();
      try {
        if (video.readyState >= 2 && video.videoWidth) {
          var scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
          var w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale);
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          ctx.drawImage(video, 0, 0, w, h);
          var pixels = ctx.getImageData(0, 0, w, h);
          var hit = root.jsQR(pixels.data, w, h, { inversionAttempts: 'dontInvert' });
          if (hit) return accept(hit.data);
          if (worker) {
            pending = true;
            worker.postMessage(pixels, [pixels.data.buffer]);
            return;
          }
          var id = code.waves.decode(pixels);
          if (id) return accept(null, id);
        }
        timer = setTimeout(frame, 155);
      } catch (error) { failed(); }
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return failed();
    video.hidden = false;
    video.setAttribute('data-camera', 'active');
    page.status.textContent = 'Apunta a las ondas o al QR de Sonaris.';
    var capture;
    try {
      capture = navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
    } catch (error) { return failed(); }
    capture
      .then(function (result) {
        if (stopped || !page.current() || document.hidden) return release(result);
        stream = result;
        video.srcObject = result;
        timer = setTimeout(failed, 10000);
        return Promise.all([video.play(), ready()]).then(function () {
          clearTimeout(timer);
          frame();
        });
      }).catch(function () { if (!stopped) failed(); });
  }

  code.scanner = function (host) {
    var search = document.getElementById('search-form');
    var trigger = ui.button(search, 'Escanear', scan);
    trigger.setAttribute('aria-label', 'Escanear código Sonaris o pegar enlace');
    function scan() {
      var page = ui.open('Escanear código Sonaris');
      var body = page.body;
      ui.element('h2', body, 'Escanea un código Sonaris');
      var video = ui.element('video', body);
      video.muted = true;
      video.setAttribute('playsinline', '');
      var field = ui.element('input', body);
      field.placeholder = 'Pega un enlace Sonaris';
      field.setAttribute('aria-label', field.placeholder);
      field.autocomplete = 'off';
      field.autocapitalize = 'none';
      field.spellcheck = false;
      field.maxLength = 256;
      var bar = ui.element('div', body);
      bar.className = 'code-actions';
      var submit = ui.button(bar, 'Abrir enlace', function () { accept(field.value); });
      var retry = ui.button(bar, 'Reiniciar cámara', scan);
      field.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') accept(field.value);
      });
      field.addEventListener('focus', function () { if (page.stop) page.stop(); });
      function accept(value, waveId) {
        if (!page.current() || submit.disabled) return;
        page.stop();
        submit.disabled = retry.disabled = true;
        page.status.textContent = 'Buscando en tu biblioteca…';
        var reference = waveId ? code.waves.resolve(waveId) : Promise.resolve(value);
        reference.then(function (link) {
          if (page.current()) return code.read(page.api, link);
        }).then(function (result) {
          if (!page.current() || !result) return;
          var item = result.item;
          if (result.kind === 's') {
            body.textContent = '';
            page.status.textContent = '';
            if (item.coverArt || item.albumId) {
              var cover = ui.element('img', body);
              cover.alt = '';
              cover.width = 160;
              cover.onerror = function () { cover.hidden = true; };
              cover.src = page.api.coverUrl(item.coverArt || item.albumId, 320);
            }
            ui.element('h2', body, item.title || 'Canción');
            ui.element('p', body, [item.artist, item.album].filter(Boolean).join(' · '));
            if (item.albumId) ui.button(body, 'Ir al álbum', function () {
              if (!page.current()) return;
              ui.close();
              host.album({ id: item.albumId, name: item.album });
            });
            return;
          }
          ui.close();
          if (result.kind === 'a') host.album(item, true, item);
          if (result.kind === 'r') host.artist(item, true, item);
          if (result.kind === 'p') host.playlist(item.id, true, item);
        }).catch(function (error) {
          if (!page.current()) return;
          submit.disabled = retry.disabled = false;
          page.status.textContent = error.message;
        });
      }
      if (!page.api) {
        video.hidden = true;
        field.hidden = bar.hidden = true;
        page.status.textContent = 'Inicia sesión para abrir este contenido.';
        return;
      }
      camera(page, video, accept);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && document.querySelector('#code-layer video')) ui.close();
    });
  };
})(window);
