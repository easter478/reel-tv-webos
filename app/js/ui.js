/* Remote-control focus engine. Zones: Buttons (spatial between [data-f] elements), VList and VGrid (virtual, for huge lists).
 * Left/right/up/down first go to the zone; if it can't move, UI follows zone.nav[dir] to the next zone. */
'use strict';

var UI = {
  zones: {}, cur: null, lastRect: null,
  reg: function (name, zone) { zone.name = name; this.zones[name] = zone; return zone; },
  focus: function (name, opts) {
    var z = typeof name === 'string' ? this.zones[name] : name;
    if (!z || !z.canFocus()) return false;
    if (this.cur && this.cur !== z) { this.lastRect = this.cur.rect(); this.cur.blur(); }
    this.cur = z; z.active = true; z.onFocus(opts || {});
    if (this.onZone) this.onZone(z);
    return true;
  },
  key: function (dir) {
    var z = this.cur; if (!z) return;
    if (z.move(dir)) return;
    var t = z.nav && z.nav[dir];
    if (typeof t === 'function') t = t();
    var list = Array.isArray(t) ? t : [t];
    for (var i = 0; i < list.length; i++) if (list[i] && this.focus(list[i], { from: dir })) return;
  },
  enter: function () { if (this.cur) this.cur.enter(); },
  item: function () { return this.cur && this.cur.item ? this.cur.item() : null; },
  refresh: function () { if (this.cur) this.cur.refresh(); }
};

function ensureVisible(el, root) {
  var p = el.parentNode;
  while (p && p !== root && p !== document.body) {
    if (p.classList && (p.classList.contains('scroll-y') || p.classList.contains('scroll-x') || p.classList.contains('strip') || p.classList.contains('p-scroll'))) {
      var pr = p.getBoundingClientRect(), r = el.getBoundingClientRect(), k = pr.height / (p.clientHeight || 1) || 1, m = 40 * k;
      if (r.bottom + m > pr.bottom) p.scrollTop += (r.bottom + m - pr.bottom) / k;
      else if (r.top - m < pr.top) p.scrollTop -= (pr.top - r.top + m) / k;
      if (r.right + m > pr.right) p.scrollLeft += (r.right + m - pr.right) / k;
      else if (r.left - m < pr.left) p.scrollLeft -= (pr.left - r.left + m) / k;
    }
    p = p.parentNode;
  }
}

/* ---------- Buttons: any [data-f] inside el ---------- */
function Buttons(el, opts) {
  this.el = el; this.opts = opts || {}; this.nav = this.opts.nav || {}; this.at = null; this.active = false;
  var self = this;
  el.addEventListener('mousemove', function (e) {
    var t = e.target.closest ? e.target.closest('[data-f]') : null;
    if (t && el.contains(t) && t !== self.at) { if (UI.cur !== self) UI.focus(self); self.set(t); }
  });
  el.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-f]') : null;
    if (t && el.contains(t)) { if (UI.cur !== self) UI.focus(self); self.set(t); self.enter(); }
  });
}
Buttons.prototype = {
  items: function () {
    return [].slice.call(this.el.querySelectorAll('[data-f]')).filter(function (e) { return e.offsetParent !== null || e === document.activeElement; });
  },
  canFocus: function () { return this.items().length > 0; },
  rect: function () { return this.at ? this.at.getBoundingClientRect() : this.el.getBoundingClientRect(); },
  set: function (e) {
    if (this.at) this.at.classList.remove('focus');
    this.at = e;
    if (e) { if (this.active) e.classList.add('focus'); ensureVisible(e, this.el); }
    if (this.opts.onMove) this.opts.onMove(e);
  },
  onFocus: function (o) {
    var items = this.items();
    if (this.at && items.indexOf(this.at) >= 0 && !o.reset) return this.set(this.at);
    var pick = null;
    if (o.el) pick = o.el;
    else if (this.opts.first) pick = this.el.querySelector(this.opts.first);
    if (!pick && UI.lastRect && o.from) pick = nearest(items, UI.lastRect, o.from);
    this.set(pick || items[0]);
  },
  blur: function () { this.active = false; if (this.at) this.at.classList.remove('focus'); },
  refresh: function () {
    // Re-find the element after a re-render (same data-id / data-act).
    if (this.at && !document.body.contains(this.at)) {
      var sel = this.at.getAttribute('data-key');
      var again = sel ? this.el.querySelector('[data-key="' + sel.replace(/"/g, '\\"') + '"]') : null;
      this.at = null; this.set(again || this.items()[0]);
    } else if (this.at && this.active) this.at.classList.add('focus');
    else if (!this.at) this.set(this.items()[0]);
  },
  move: function (dir) {
    var items = this.items(); if (!this.at || items.indexOf(this.at) < 0) { this.set(items[0]); return true; }
    var n = spatial(items, this.at, dir);
    if (n) { this.set(n); return true; }
    return false;
  },
  enter: function () { if (this.at && this.opts.onAct) this.opts.onAct(this.at); },
  item: function () { return this.at && this.at.dataset.fav ? { fav: this.at.dataset.fav } : null; }
};
function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
function spatial(items, from, dir) {
  var a = from.getBoundingClientRect(), best = null, bs = Infinity, ac = center(a);
  items.forEach(function (e) {
    if (e === from) return;
    var b = e.getBoundingClientRect(), bc = center(b), p, s;
    if (dir === 'right') { if (b.left < a.right - 6) return; p = b.left - a.right; s = Math.abs(bc.y - ac.y); if (b.top < a.bottom && b.bottom > a.top) s = 0; }
    if (dir === 'left') { if (b.right > a.left + 6) return; p = a.left - b.right; s = Math.abs(bc.y - ac.y); if (b.top < a.bottom && b.bottom > a.top) s = 0; }
    if (dir === 'down') { if (b.top < a.bottom - 6) return; p = b.top - a.bottom; s = Math.abs(bc.x - ac.x); if (b.left < a.right && b.right > a.left) s = s / 4; }
    if (dir === 'up') { if (b.bottom > a.top + 6) return; p = a.top - b.bottom; s = Math.abs(bc.x - ac.x); if (b.left < a.right && b.right > a.left) s = s / 4; }
    var sc = p + s * 2.2;
    if (sc < bs) { bs = sc; best = e; }
  });
  return best;
}
function nearest(items, r, dir) {
  var c = center(r), best = null, bs = Infinity;
  items.forEach(function (e) {
    var b = center(e.getBoundingClientRect());
    var d = dir === 'left' || dir === 'right' ? Math.abs(b.y - c.y) * 3 + Math.abs(b.x - c.x) : Math.abs(b.x - c.x) * 3 + Math.abs(b.y - c.y);
    if (d < bs) { bs = d; best = e; }
  });
  return best;
}

/* ---------- VList: virtual vertical list ---------- */
function VList(el, opts) {
  this.el = el; this.o = opts; this.nav = opts.nav || {}; this.idx = 0; this.top = 0; this.active = false;
  var self = this;
  el.classList.add('vlist');
  el.addEventListener('mousemove', function (e) {
    var t = e.target.closest ? e.target.closest('[data-i]') : null;
    if (!t || !el.contains(t)) return;
    var i = +t.getAttribute('data-i');
    if (self.o.skip && self.o.skip(i)) return;
    if (UI.cur !== self) UI.focus(self);
    if (i !== self.idx) { self.idx = i; self.draw(); self.changed(); }
  });
  el.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-i]') : null;
    if (t && el.contains(t) && !(self.o.skip && self.o.skip(+t.getAttribute('data-i')))) { self.idx = +t.getAttribute('data-i'); if (UI.cur !== self) UI.focus(self); self.draw(); self.enter(); }
  });
  el.addEventListener('wheel', function (e) { e.preventDefault(); self.move(e.deltaY > 0 ? 'down' : 'up'); }, { passive: false });
}
VList.prototype = {
  step: function () { return this.o.rowH + (this.o.gap || 0); },
  count: function () { return this.o.count(); },
  canFocus: function () { return this.count() > 0; },
  rect: function () { var r = this.el.getBoundingClientRect(), k = r.height / (this.el.clientHeight || 1); return { left: r.left, right: r.right, width: r.width, top: r.top + (this.idx * this.step() - this.top) * k, height: this.o.rowH * k, bottom: r.top + (this.idx * this.step() - this.top + this.o.rowH) * k }; },
  onFocus: function (o) {
    if (o.from && UI.lastRect && this.o.matchY) {
      // Land on the row level with where focus came from.
      var r = this.el.getBoundingClientRect(), k = r.height / (this.el.clientHeight || 1);
      var y = (UI.lastRect.top + UI.lastRect.height / 2 - r.top) / k + this.top, i = Math.floor(y / this.step());
      if (i >= 0 && i < this.count()) this.idx = i;
    }
    this.fix(1); this.draw();
  },
  blur: function () { this.active = false; this.draw(); },
  refresh: function () { this.fix(1); this.draw(); },
  fix: function (dir) {
    var n = this.count();
    if (this.idx >= n) this.idx = n - 1; if (this.idx < 0) this.idx = 0;
    if (this.o.skip) { var g = 0; while (this.o.skip(this.idx) && g++ < 1000) { this.idx += dir; if (this.idx >= n) { this.idx = n - 1; dir = -1; } if (this.idx < 0) { this.idx = 0; dir = 1; } } }
  },
  set: function (i) { this.idx = i; this.fix(1); this.draw(); },
  move: function (dir) {
    var n = this.count(), d = dir === 'down' ? 1 : dir === 'up' ? -1 : dir === 'pgdn' ? this.page() : dir === 'pgup' ? -this.page() : 0;
    if (!d) return this.o.side ? this.o.side(dir) : false;
    var i = this.idx + d;
    if (Math.abs(d) > 1) i = Math.max(0, Math.min(n - 1, i));
    while (i >= 0 && i < n && this.o.skip && this.o.skip(i)) i += d > 0 ? 1 : -1;
    if (i < 0 || i >= n) return false;
    this.idx = i; this.draw(); this.changed(); return true;
  },
  page: function () { return Math.max(1, Math.floor(this.el.clientHeight / this.step()) - 1); },
  changed: function () { if (this.o.onChange) this.o.onChange(this.idx); },
  draw: function () {
    var h = this.el.clientHeight || 600, st = this.step(), n = this.count(), y = this.idx * st;
    if (y < this.top) this.top = Math.max(0, y - (this.idx > 0 ? st * 0.5 : 0));
    if (y + this.o.rowH > this.top + h) this.top = y + this.o.rowH - h + (this.idx < n - 1 ? st * 0.5 : 0);
    this.top = Math.max(0, Math.min(this.top, Math.max(0, n * st - (this.o.gap || 0) - h)));
    var from = Math.max(0, Math.floor(this.top / st)), to = Math.min(n, Math.ceil((this.top + h) / st) + 1), html = '';
    for (var i = from; i < to; i++) {
      var cls = (this.o.cls ? (typeof this.o.cls === 'function' ? this.o.cls(i) : this.o.cls) : '') + (i === this.idx ? ' sel' + (this.active ? ' focus' : '') : '');
      html += '<div class="' + cls + '" data-i="' + i + '" style="top:' + (i * st - this.top) + 'px;height:' + this.o.rowH + 'px">' + this.o.render(i, i === this.idx) + '</div>';
    }
    this.el.innerHTML = html;
  },
  enter: function () { if (this.o.onEnter && this.count()) this.o.onEnter(this.idx); },
  item: function () { return this.o.item ? this.o.item(this.idx) : null; }
};

/* ---------- VGrid: virtual grid ---------- */
function VGrid(el, opts) {
  this.el = el; this.o = opts; this.nav = opts.nav || {}; this.idx = 0; this.top = 0; this.active = false;
  var self = this;
  el.classList.add('vgrid');
  el.addEventListener('mousemove', function (e) {
    var t = e.target.closest ? e.target.closest('[data-i]') : null;
    if (!t || !el.contains(t)) return;
    var i = +t.getAttribute('data-i');
    if (UI.cur !== self) UI.focus(self);
    if (i !== self.idx) { self.idx = i; self.draw(); self.changed(); }
  });
  el.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-i]') : null;
    if (t && el.contains(t)) { self.idx = +t.getAttribute('data-i'); if (UI.cur !== self) UI.focus(self); self.draw(); self.enter(); }
  });
  el.addEventListener('wheel', function (e) { e.preventDefault(); self.move(e.deltaY > 0 ? 'down' : 'up'); }, { passive: false });
}
VGrid.prototype = {
  cols: function () { var w = this.el.clientWidth || 1200; return Math.max(1, Math.floor((w + this.o.gapX) / (this.o.cellW + this.o.gapX))); },
  stepY: function () { return this.o.cellH + this.o.gapY; },
  count: function () { return this.o.count(); },
  canFocus: function () { return this.count() > 0; },
  rect: function () { var r = this.el.getBoundingClientRect(), k = r.height / (this.el.clientHeight || 1), c = this.cols(), row = Math.floor(this.idx / c), col = this.idx % c; var x = r.left + (this.o.pad + col * (this.o.cellW + this.o.gapX)) * k, y = r.top + (this.o.pad + row * this.stepY() - this.top) * k; return { left: x, top: y, width: this.o.cellW * k, height: this.o.cellH * k, right: x + this.o.cellW * k, bottom: y + this.o.cellH * k }; },
  onFocus: function (o) {
    if (o.from === 'right' && UI.lastRect) { var c = this.cols(), r = this.el.getBoundingClientRect(), k = r.height / (this.el.clientHeight || 1); var row = Math.floor(((UI.lastRect.top - r.top) / k + this.top) / this.stepY()); var vis = Math.floor(this.top / this.stepY()); row = Math.max(vis, row); this.idx = Math.min(this.count() - 1, Math.max(0, row * c)); }
    if (this.idx >= this.count()) this.idx = Math.max(0, this.count() - 1);
    this.draw();
  },
  blur: function () { this.active = false; this.draw(); },
  refresh: function () { if (this.idx >= this.count()) this.idx = Math.max(0, this.count() - 1); this.draw(); },
  move: function (dir) {
    var c = this.cols(), n = this.count(), i = this.idx;
    if (dir === 'left') { if (i % c === 0) return false; i--; }
    else if (dir === 'right') { if (i % c === c - 1 || i + 1 >= n) return false; i++; }
    else if (dir === 'up') { if (i - c < 0) return false; i -= c; }
    else if (dir === 'down') { if (i + c >= n) { if (Math.floor(i / c) < Math.floor((n - 1) / c)) i = n - 1; else return false; } else i += c; }
    else if (dir === 'pgdn') i = Math.min(n - 1, i + c * 2);
    else if (dir === 'pgup') i = Math.max(0, i - c * 2);
    this.idx = i; this.draw(); this.changed(); return true;
  },
  changed: function () { if (this.o.onChange) this.o.onChange(this.idx); },
  set: function (i) { this.idx = i; this.draw(); },
  draw: function () {
    var c = this.cols(), h = this.el.clientHeight || 700, st = this.stepY(), n = this.count(), pad = this.o.pad || 0;
    var row = Math.floor(this.idx / c), y = pad + row * st;
    if (y - pad < this.top) this.top = Math.max(0, y - pad);
    if (y + this.o.cellH + pad > this.top + h) this.top = y + this.o.cellH + pad - h;
    var r0 = Math.max(0, Math.floor((this.top - pad) / st)), r1 = Math.ceil((this.top + h) / st) + 1, html = '';
    for (var r = r0; r <= r1; r++) for (var k = 0; k < c; k++) {
      var i = r * c + k; if (i >= n) break;
      var cls = (this.o.cls || '') + (i === this.idx && this.active ? ' focus' : '');
      html += '<div class="' + cls + '" data-i="' + i + '" style="left:' + (pad + k * (this.o.cellW + this.o.gapX)) + 'px;top:' + (pad + r * st - this.top) + 'px;width:' + this.o.cellW + 'px">' + this.o.render(i) + '</div>';
    }
    this.el.innerHTML = html || (this.o.empty ? this.o.empty() : '');
  },
  enter: function () { if (this.o.onEnter && this.count()) this.o.onEnter(this.idx); },
  item: function () { return this.o.item ? this.o.item(this.idx) : null; }
};
