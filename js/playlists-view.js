(function (root) {
  'use strict';

  // Sin distinguir mayúsculas ni tildes.
  function fold(text) {
    var value = String(text || '').toLowerCase();
    return value.normalize ? value.normalize('NFD').replace(/[̀-ͯ]/g, '') : value;
  }

  function node(tag, className, text) {
    var element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function create(options) {
    var items = options.items;
    var selected = 'all';
    var query = '';
    var current = null;

    // Aplica pestaña y búsqueda, y recalcula los contadores.
    function refresh() {
      if (!current) return;
      var needle = fold(query).trim();
      var matches = 0;
      current.sections.forEach(function (entry) {
        var visible = 0;
        var total = 0;
        Array.prototype.forEach.call(entry.list.children, function (child) {
          if (child === entry.empty) return;
          total += 1;
          var show = !needle || fold(child.textContent).indexOf(needle) !== -1;
          child.hidden = !show;
          if (show) visible += 1;
        });
        entry.count.textContent = String(total);
        entry.empty.hidden = total > 0;
        var chosen = selected === 'all' || selected === entry.key;
        // Al buscar se ocultan los apartados sin coincidencias.
        entry.element.hidden = !chosen || (Boolean(needle) && !visible);
        if (chosen) matches += visible;
      });
      current.noResults.hidden = !needle || matches > 0;
      current.chips.forEach(function (chip) {
        var active = chip.key === selected;
        chip.element.setAttribute('aria-pressed', String(active));
        chip.element.className = 'lists-chip' + (active ? ' is-active' : '');
      });
    }

    // sections: { key, label, title, listClass, emptyText, fill(list) }
    function render(sections) {
      var toolbar = node('div', 'lists-toolbar');
      var chipBar = node('div', 'lists-chips');
      var search = node('input', 'lists-filter');
      search.type = 'search';
      search.placeholder = 'Filtrar en tus listas';
      search.setAttribute('aria-label', 'Filtrar en tus listas');
      search.value = query;
      search.addEventListener('input', function () {
        query = search.value;
        refresh();
      });

      current = { sections: [], chips: [], noResults: node('p', 'lists-no-results', 'Nada coincide con la búsqueda.') };

      function addChip(key, label, count) {
        var chip = node('button', 'lists-chip', label);
        chip.type = 'button';
        if (count) chip.appendChild(count);
        chip.addEventListener('click', function () {
          selected = key;
          refresh();
        });
        chipBar.appendChild(chip);
        current.chips.push({ key: key, element: chip });
      }

      toolbar.appendChild(chipBar);
      toolbar.appendChild(search);
      items.appendChild(toolbar);
      addChip('all', 'Todo');

      sections.forEach(function (section) {
        var element = node('section', 'lists-subsection lists-' + section.key);
        element.id = 'lists-' + section.key + '-subsection';
        element.appendChild(node('h2', 'lists-subsection-title', section.title));
        var list = node('div', section.listClass);
        element.appendChild(list);
        section.fill(list);
        var empty = node('p', 'home-empty lists-empty', section.emptyText);
        element.appendChild(empty);
        items.appendChild(element);
        var count = node('span', 'lists-chip-count');
        addChip(section.key, section.label, count);
        current.sections.push({ key: section.key, element: element, list: list, empty: empty, count: count });
      });

      items.appendChild(current.noResults);
      refresh();
    }

    return {
      render: render,
      refresh: refresh,
      // Otra cuenta no debe heredar la búsqueda anterior.
      reset: function () {
        selected = 'all';
        query = '';
        current = null;
      }
    };
  }

  root.SonarisPlaylistsView = { create: create, fold: fold };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisPlaylistsView;
})(typeof globalThis !== 'undefined' ? globalThis : this);
