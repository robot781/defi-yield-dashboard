// Background picker: tries Jakub's Grok Imagine tile patterns behind the dashboard.
// Click the small button bottom-left (or press "b") to cycle: none -> 1 -> 2 -> 3 -> 4.
(function () {
  var KEY = 'yd.bg';
  var OPTIONS = ['none', '1', '2', '3', '4', '5', '6'];
  var NAMES = { none: 'plain', '1': 'blue grid', '2': 'purple waves', '3': 'dark dots', '4': 'green hex', '5': 'steel hex', '6': 'carbon facets' };

  function read() {
    var m = /[?&]bg=(none|[1-6])/.exec(location.search);
    if (m) return m[1];
    try { return localStorage.getItem(KEY) || 'none'; } catch (e) { return 'none'; }
  }
  function save(v) {
    try { localStorage.setItem(KEY, v); } catch (e) { /* private mode: just don't remember */ }
  }
  function apply(v) {
    if (v === 'none') document.body.removeAttribute('data-bg');
    else document.body.setAttribute('data-bg', v);
    var btn = document.getElementById('bg-picker');
    if (btn) btn.textContent = 'bg: ' + NAMES[v];
  }
  function next() {
    var cur = read();
    var v = OPTIONS[(OPTIONS.indexOf(cur) + 1) % OPTIONS.length];
    save(v);
    apply(v);
  }

  function init() {
    var btn = document.createElement('button');
    btn.id = 'bg-picker';
    btn.type = 'button';
    btn.title = 'Cycle background (b)';
    btn.addEventListener('click', next);
    document.body.appendChild(btn);
    apply(read());
    document.addEventListener('keydown', function (e) {
      var t = e.target && e.target.tagName;
      if (e.key === 'b' && !e.ctrlKey && !e.metaKey && !e.altKey && t !== 'INPUT' && t !== 'TEXTAREA' && t !== 'SELECT') next();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
