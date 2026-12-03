/* Reel TV core: icons, helpers, service bridge, encrypted storage, prefs. ES2017, no ?. / ?? (Chromium 87). */
'use strict';

var ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-6h6v6"/>',
  tv: '<rect x="2" y="6" width="20" height="13" rx="2"/><path d="m8 2 4 4 4-4"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4M3 12h18"/>',
  series: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M6 3h12M4 5h16"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  play: '<path d="M6 4l14 8-14 8z" fill="currentColor"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  server: '<rect x="2" y="3" width="20" height="8" rx="2"/><rect x="2" y="13" width="20" height="8" rx="2"/><path d="M6 7h.01M6 17h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M16 7l3 3M14 9l2 2"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>'
};
function ic(n, extra) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ' + (extra || '') + '>' + ICONS[n] + '</svg>'; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function hue(s) { var h = 7; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h % 360; }
function artBg(s) { var h = hue(s); return 'background: radial-gradient(120% 90% at 20% 10%, hsl(' + h + ' 70% 50%), transparent 60%), radial-gradient(100% 100% at 90% 90%, hsl(' + ((h + 60) % 360) + ' 65% 38%), transparent 60%), linear-gradient(135deg, hsl(' + ((h + 200) % 360) + ' 40% 16%), hsl(' + h + ' 35% 8%));'; }
function initials(n) { var w = String(n || '?').replace(/^[A-Z]{2,3}\s*[|:\-]\s*/, '').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] + (w[2] ? w[2][0] : '') : (w[0] || '?').slice(0, 3)).toUpperCase(); }
function logoHtml(name, url, cls) {
  var h = hue(name);
  return '<div class="logo-b ' + (cls || '') + (url ? ' has-img' : '') + '" style="background:hsl(' + h + ' 55% 40%)">' +
    (url ? '<img src="' + esc(url) + '" alt="" onerror="this.parentNode.classList.remove(\'has-img\');this.remove()">' : '') +
    '<span' + (url ? ' style="visibility:hidden"' : '') + '>' + esc(initials(name)) + '</span></div>';
}
function hm(t) { var d = new Date(t); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
function dur(sec) { sec = Math.max(0, Math.floor(sec || 0)); var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + s).slice(-2); }
function num(n) { return (n || 0).toLocaleString('en-GB'); }
function ago(t) { if (!t) return 'never'; var m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

/* ---------- Bridge to the TV helper service ---------- */
var Bridge = {
  base: '', ok: false,
  init: function () {
    var self = this;
    return new Promise(function (resolve) {
      function probe(ports) {
        if (!ports.length) { resolve(false); return; }
        var p = ports.shift();
        fetch('http://127.0.0.1:' + p + '/api/info').then(function (r) { return r.json(); }).then(function () {
          self.base = 'http://127.0.0.1:' + p; self.ok = true; resolve(true);
        }).catch(function () { probe(ports); });
      }
      if (window.PalmServiceBridge) {
        // On the TV: start our JS service, it answers with its port.
        var b = new window.PalmServiceBridge(), done = false;
        b.onservicecallback = function (msg) {
          if (done) return; done = true;
          var r = {}; try { r = JSON.parse(msg); } catch (e) {}
          if (r.port) { self.base = 'http://127.0.0.1:' + r.port; self.ok = true; resolve(true); } else probe([8686, 8687, 8688, 8689, 8690]);
        };
        b.call('luna://com.reeltv.app.service/start', '{}');
        Bridge._keep = b;
        setTimeout(function () { if (!done) { done = true; probe([8686, 8687, 8688, 8689, 8690]); } }, 8000);
      } else probe([8686, 8687, 8688, 8689, 8690]);
    });
  },
  proxied: function (u, headers) {
    if (!this.ok) return u;
    return this.base + '/proxy?u=' + encodeURIComponent(u) + (headers ? '&h=' + encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(headers))))) : '');
  },
  text: function (u, headers) {
    return fetch(this.proxied(u, headers)).then(function (r) {
      if (!r.ok) throw new Error('The server answered ' + r.status);
      return r.text();
    });
  },
  json: function (u, headers) {
    return this.text(u, headers).then(function (t) {
      try { return JSON.parse(t); } catch (e) { throw new Error('The server sent something unexpected'); }
    });
  },
  post: function (path, body) {
    return fetch(this.base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then(function (r) { return r.json(); });
  },
  get: function (path) { return fetch(this.base + path).then(function (r) { return r.json(); }); }
};

/* ---------- Encrypted storage (IndexedDB + non-extractable AES-GCM key) ---------- */
var Store = {
  db: null, key: null,
  init: function () {
    var self = this;
    return new Promise(function (resolve) {
      var req = indexedDB.open('reeltv', 1);
      req.onupgradeneeded = function () { req.result.createObjectStore('kv'); };
      req.onsuccess = function () { self.db = req.result; self._key().then(resolve, function () { resolve(); }); };
      req.onerror = function () { resolve(); };
    });
  },
  _raw: function (op, k, v) {
    var db = this.db;
    return new Promise(function (resolve, reject) {
      if (!db) return resolve(null);
      var tx = db.transaction('kv', op === 'get' ? 'readonly' : 'readwrite'), st = tx.objectStore('kv');
      var r = op === 'get' ? st.get(k) : op === 'del' ? st.delete(k) : st.put(v, k);
      r.onsuccess = function () { resolve(r.result); }; r.onerror = function () { reject(r.error); };
    });
  },
  _key: function () {
    var self = this;
    if (!window.crypto || !crypto.subtle) return Promise.resolve();
    return self._raw('get', '__key').then(function (k) {
      if (k) { self.key = k; return; }
      return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']).then(function (nk) {
        self.key = nk; return self._raw('put', '__key', nk);
      });
    });
  },
  put: function (name, obj) {
    var self = this, data = new TextEncoder().encode(JSON.stringify(obj));
    if (!self.key) return self._raw('put', name, { plain: JSON.stringify(obj) });
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, self.key, data).then(function (ct) {
      return self._raw('put', name, { iv: iv, ct: ct });
    });
  },
  get: function (name) {
    var self = this;
    return self._raw('get', name).then(function (v) {
      if (!v) return null;
      if (v.plain) return JSON.parse(v.plain);
      if (!self.key) return null;
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, self.key, v.ct).then(function (pt) {
        return JSON.parse(new TextDecoder().decode(pt));
      });
    }).catch(function () { return null; });
  },
  del: function (name) { return this._raw('del', name); }
};

/* ---------- Prefs (no logins in here) ---------- */
var Prefs = {
  d: null,
  load: function () {
    try { this.d = JSON.parse(localStorage.getItem('reeltv.prefs') || '{}'); } catch (e) { this.d = {}; }
    var def = { theme: 'cinema', wall: 'aurora', favs: {}, recent: [], resume: {}, active: '', preview: true, liveFmt: 'm3u8', lastCh: false, hideEmpty: false, lastChKey: '' };
    for (var k in def) if (!(k in this.d)) this.d[k] = def[k];
    return this.d;
  },
  save: function () { try { localStorage.setItem('reeltv.prefs', JSON.stringify(this.d)); } catch (e) {} }
};
