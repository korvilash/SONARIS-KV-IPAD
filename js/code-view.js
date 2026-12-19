(function (root) {
  'use strict';
  var code = root.SonarisCode;
  var host, active;
  function element(tag, parent, text) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  function button(parent, text, run) {
    var b = element('button', parent, text);
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
  }
  function close() {
    var page = active;
    if (!page) return;
    active = null;
    if (page.stop) page.stop();
    page.layer.remove();
    if (page.previous && page.previous.isConnected) page.previous.focus({ preventScroll: true });
  }
  function open(label) {
    close();
    var page = active = { previous: document.activeElement, api: host.api(), route: host.route() };
    page.current = function () {
      return active === page && page.api === host.api() && page.route === host.route();
    };
    var layer = page.layer = element('div', document.body);
    layer.id = 'code-layer';
    layer.className = 'code-layer code-' + host.mode;
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', label);
    layer.addEventListener('click', function (e) { if (e.target === layer) close(); });
    page.box = element('div', layer);
    page.box.className = 'code-box';
    page.body = element('div', page.box);
    page.body.className = 'code-body';
    page.status = element('div', page.box);
    page.status.setAttribute('role', 'status');
    var exit = button(page.box, host.mode === 'tv' ? '↶ Volver' : 'Cerrar', close);
    exit.id = 'code-close';
    exit.focus({ preventScroll: true });
    layer.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var nodes = layer.querySelectorAll('button:not(:disabled), input:not([hidden])');
      var first = nodes[0], last = nodes[nodes.length - 1];
      if (e.target === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    });
    return page;
  }
  function show(kind, item) {
    var page = open('Código Sonaris');
    page.status.textContent = 'Preparando código…';
    var api = page.api;
    var ready = kind === 'p' ? code.load(api, kind, String(item.id)) : Promise.resolve(item);
    ready.then(function (data) {
      if (!page.current()) return;
      return code.link(api, kind, data).then(function (value) {
        if (!page.current()) return;
        var landscape = root.matchMedia('(min-width: 760px) and (orientation: landscape)');
        var ticket = code.ticket(api, kind, data, value, !landscape.matches);
        return Promise.all([ticket, code.waves.issue(value, kind)]).then(function (result) {
          var canvas = result[0], id = result[1];
          if (canvas.width > canvas.height) page.box.classList.add('code-landscape');
          if (!page.current()) return;
          page.status.textContent = id ? '' : 'QR disponible. Para usar ondas, conecta o actualiza Sonaris Listen.';
          page.body.appendChild(canvas);
          if (id) {
            var showing = true;
            page.layer.classList.add('has-waves');
            canvas.setWave(id);
            var toggle = button(page.body, 'Mostrar QR', function () {
              showing = !showing;
              canvas.setWave(showing ? id : null);
              toggle.textContent = showing ? 'Mostrar QR' : 'Mostrar ondas';
            });
            toggle.className = 'wave-toggle';
          }
          code.actions(page, value, canvas);
        });
      });
    }).catch(function (error) {
      if (page.current()) page.status.textContent = error.message || 'No se pudo generar el código.';
    });
  }
  function add(parent, kind, item) {
    if (!host || !code.valid(kind, item)) return;
    var b = button(null, host.mode === 'mobile' ? 'Código Sonaris' : 'Mostrar código', function () {
      show(kind, item);
    });
    if (kind === 's') {
      b.className = 'code-track';
      b.title = 'Mostrar código';
      b.setAttribute('aria-label', 'Mostrar código de ' + (item.title || 'canción'));
      b.textContent = '';
      var icon = element('span', b);
      icon.setAttribute('aria-hidden', 'true');
    } else b.className = 'detail-action';
    if (Array.isArray(parent)) parent.push(b);
    else parent.appendChild(b);
  }
  code.init = function (options) {
    host = options;
    document.addEventListener('keydown', function (e) {
      if (!active || e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      e.preventDefault();
      close();
    }, true);
    root.addEventListener('pagehide', close);
    if (code.scanner) code.scanner(host);
  };
  code.ui = { open: open, close: close, element: element, button: button };
  code.isOpen = function () { return !!active; };
  code.close = close;
  code.show = show;
  code.add = add;
})(window);
