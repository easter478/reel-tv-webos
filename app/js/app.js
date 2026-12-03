/* Reel TV app: screens, side panel, player, phone pairing. */
'use strict';

var $ = function (s) { return document.querySelector(s); };
var stage = $('#stage');
var A = {
  pls: [], pl: null, data: null, epg: {}, sepg: {}, byKey: {}, screen: '', entry: '', status: '', statusSpin: false,
  liveCats: [], liveCat: 0, liveView: 'list', guideOff: 0, memo: {},
  vod: { movies: { cat: 0, sort: 'added' }, series: { cat: 0, sort: 'added' } }, favTab: 'live',
  lastEv: 0, pair: null, addType: 'm3u', addMsg: ''
};
var VERSION = '1.0.0';

/* ---------- layout ---------- */
function fit() {
  var k = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = 'translate(' + ((innerWidth - 1920 * k) / 2) + 'px,' + ((innerHeight - 1080 * k) / 2) + 'px) scale(' + k + ')';
  A.scale = k;
  if (Player.mode === 'mini') Player.place();
}
addEventListener('resize', fit);
function toast(t) { var el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('on'); }, 2600); }
function setStatus(t, spin) { A.status = t || ''; A.statusSpin = !!spin; var s = $('#status'); if (s) s.innerHTML = (spin ? '<span class="spin"></span>' : '') + esc(A.status); }
function applyTheme() { stage.dataset.theme = Prefs.d.theme; stage.dataset.wall = Prefs.d.wall; }

/* ---------- favorites / recent / resume ---------- */
function favList() { var p = A.pl ? A.pl.id : '-'; return (Prefs.d.favs[p] = Prefs.d.favs[p] || []); }
function isFav(k) { return favList().indexOf(k) >= 0; }
function toggleFav(k) {
  if (!k) return; var f = favList(), i = f.indexOf(k);
  if (i >= 0) f.splice(i, 1); else f.unshift(k);
  Prefs.save(); A.memo = {}; toast(i >= 0 ? 'Removed from favorites' : 'Added to favorites');
  refreshScreen();
  return i < 0;
}
function addRecent(k) {
  var p = A.pl.id; Prefs.d.recent = Prefs.d.recent.filter(function (r) { return !(r.p === p && r.k === k); });
  Prefs.d.recent.unshift({ p: p, k: k }); Prefs.d.recent = Prefs.d.recent.slice(0, 40); Prefs.d.lastChKey = k; Prefs.save(); A.memo.recent = null;
}
function recentList() { var p = A.pl ? A.pl.id : '-'; return Prefs.d.recent.filter(function (r) { return r.p === p; }).map(function (r) { return A.byKey[r.k]; }).filter(Boolean); }
function resumeKey(k) { return (A.pl ? A.pl.id : '-') + '|' + k; }
function resumeOf(k) { return Prefs.d.resume[resumeKey(k)]; }
function continueList() {
  var p = (A.pl ? A.pl.id : '-') + '|', out = [];
  Object.keys(Prefs.d.resume).forEach(function (rk) { if (rk.indexOf(p) === 0) { var r = Prefs.d.resume[rk]; if (r.t > 30 && (!r.d || r.t < r.d * 0.95)) out.push(r); } });
  return out.sort(function (a, b) { return b.at - a.at; }).slice(0, 14);
}

/* ---------- EPG ---------- */
function progsOf(ch) { return A.epg[ch.k] || (A.sepg[ch.k] && A.sepg[ch.k].p) || null; }
function nowNext(ch) {
  var p = progsOf(ch), t = Date.now(), out = { now: null, next: null, later: null };
  if (!p) return out;
  for (var i = 0; i < p.length; i++) if (p[i][0] <= t && p[i][1] > t) { out.now = p[i]; out.next = p[i + 1] || null; out.later = p[i + 2] || null; break; }
  if (!out.now) for (i = 0; i < p.length; i++) if (p[i][0] > t) { out.next = p[i]; out.later = p[i + 1] || null; break; }
  return out;
}
function pct(p) { return p ? Math.max(0, Math.min(100, (Date.now() - p[0]) / (p[1] - p[0]) * 100)) : 0; }
function loadEpg() {
  var d = A.data; if (!d || !d.epgUrl || !Bridge.ok || !d.live.length) return;
  var pid = A.pl.id; setStatus('Loading TV guide…', true);
  Bridge.post('/api/epg', { url: d.epgUrl, ids: d.live.map(function (c) { return c.epg; }), names: d.live.map(function (c) { return c.n; }) }).then(function (r) {
    if (!A.pl || A.pl.id !== pid) return;
    var n = 0; Object.keys(r.progs || {}).forEach(function (i) { var ch = d.live[+i]; if (ch) { A.epg[ch.k] = r.progs[i]; n++; } });
    A.pl.epgAt = Date.now(); A.pl.epgCount = n; savePls();
    setStatus(n ? 'TV guide: ' + num(n) + ' channels' : 'No TV guide found for these channels', false);
    refreshScreen();
  }).catch(function () { setStatus('TV guide could not be loaded', false); });
}
function shortEpg(ch) {
  if (!A.pl || A.pl.type !== 'xtream' || !ch.src.xl || A.epg[ch.k]) return;
  var c = A.sepg[ch.k]; if (c && Date.now() - c.at < 10 * 60000) return;
  A.sepg[ch.k] = { at: Date.now(), p: c ? c.p : null };
  Xtream.shortEpg(A.pl, ch.src.xl).then(function (p) { if (p.length) { A.sepg[ch.k] = { at: Date.now(), p: p }; refreshScreen(true); } }).catch(function () {});
}

/* ---------- playlists ---------- */
function savePls() { return Store.put('playlists', A.pls); }
function plIcon(pl) { return pl.type === 'xtream' ? 'server' : pl.type === 'stalker' ? 'key' : 'link'; }
function plKind(pl) { return pl.type === 'xtream' ? 'Xtream Codes' : pl.type === 'stalker' ? 'Portal (MAC)' : 'M3U link'; }
function plAddr(pl) { return pl.type === 'xtream' ? pl.server : pl.type === 'stalker' ? pl.portal : pl.url.replace(/([?&](username|password|user|pass|token)=)[^&]*/gi, '$1•••'); }
function addPlaylist(d, fromPhone) {
  var pl = { id: uid(), type: d.type, name: d.name || 'My playlist', added: Date.now() };
  if (d.type === 'm3u') {
    var x = xtreamFromM3U(d.url);
    if (x) { pl.type = 'xtream'; pl.server = x.server; pl.user = x.user; pl.pass = x.pass; pl.epg = d.epg || ''; }
    else { pl.url = d.url; pl.epg = d.epg || ''; }
  } else if (d.type === 'xtream') { pl.server = d.server; pl.user = d.user; pl.pass = d.pass; }
  else { pl.portal = d.portal; pl.mac = d.mac; }
  A.pls.push(pl); savePls();
  closePanel(true);
  toast((fromPhone ? 'Got “' + pl.name + '” from your phone' : 'Added “' + pl.name + '”') + ' — loading…');
  usePlaylist(pl, true);
}
function usePlaylist(pl, force) {
  Player.stop();
  Prefs.d.active = pl.id; Prefs.save();
  A.pl = pl; A.data = null; A.epg = {}; A.sepg = {}; A.byKey = {}; A.memo = {}; A.liveCat = 0;
  A.vod.movies.cat = 0; A.vod.series.cat = 0;
  show('home');
  Store.get('data:' + pl.id).then(function (cached) {
    if (A.pl !== pl) return;
    if (cached) setData(cached);
    if (!cached || force || Date.now() - cached.at > 12 * 3600 * 1000) fetchData(pl, !cached);
    else loadEpg();
  });
}
function fetchData(pl, blocking) {
  setStatus('Loading ' + pl.name + '…', true);
  if (blocking) refreshScreen();
  Sources.load(pl, function (t) { if (A.pl === pl) setStatus(t, true); }).then(function (d) {
    pl.ok = true; pl.err = ''; pl.at = d.at; pl.counts = [d.live.length, d.movies.length, d.series.length]; if (d.info) pl.info = d.info;
    savePls(); Store.put('data:' + pl.id, d);
    if (A.pl !== pl) return;
    setData(d); setStatus('Loaded ' + num(d.live.length) + ' channels', false);
    loadEpg();
  }).catch(function (e) {
    pl.ok = false; pl.err = String(e.message || e); savePls();
    if (A.pl !== pl) return;
    setStatus('Could not load: ' + pl.err, false);
    toast('Could not load “' + pl.name + '”: ' + pl.err);
    refreshScreen();
  });
}
function setData(d) {
  A.data = d; A.byKey = {}; A.memo = {};
  ['live', 'movies', 'series'].forEach(function (t) { d[t].forEach(function (it) { A.byKey[it.k] = it; }); });
  buildLiveCats(); refreshScreen();
}
function buildLiveCats() {
  var d = A.data, cats = [{ id: 'all', name: 'All channels', icon: 'grid' }, { id: 'fav', name: 'Favorites', icon: 'star' }, { id: 'recent', name: 'Recently watched', icon: 'history' }];
  var regions = {}, rorder = [];
  d.groups.live.forEach(function (g) { if (g.region) { if (!(g.region in regions)) { regions[g.region] = 0; rorder.push(g.region); } regions[g.region] += g.n; } });
  if (rorder.length > 1) {
    cats.push({ head: 'Regions' });
    rorder.sort(function (a, b) { return regions[b] - regions[a]; }).forEach(function (r) { cats.push({ id: 'r:' + r, name: regionName(r), flag: r.slice(0, 4), n: regions[r] }); });
  }
  if (d.groups.live.length) cats.push({ head: 'Groups' });
  d.groups.live.forEach(function (g) { cats.push({ id: 'g:' + g.name, name: g.name, n: g.n }); });
  A.liveCats = cats;
}
function liveItems(cat) {
  if (!A.data || !cat || cat.head) return [];
  if (cat.id === 'recent') return recentList().filter(function (x) { return x.k.charAt(0) === 'l'; });
  if (A.memo[cat.id]) return A.memo[cat.id];
  var L = A.data.live, out;
  if (cat.id === 'all') out = L;
  else if (cat.id === 'fav') { var f = favList(); out = f.map(function (k) { return A.byKey[k]; }).filter(function (x) { return x && x.k.charAt(0) === 'l'; }); }
  else if (cat.id.indexOf('r:') === 0) { var r = cat.id.slice(2), gs = {}; A.data.groups.live.forEach(function (g) { if (g.region === r) gs[g.name] = 1; }); out = L.filter(function (c) { return gs[c.g]; }); }
  else { var g = cat.id.slice(2); out = L.filter(function (c) { return c.g === g; }); }
  if (cat.id !== 'fav' && Prefs.d.hideEmpty && Object.keys(A.epg).length) out = out.filter(function (c) { return A.epg[c.k]; });
  return (A.memo[cat.id] = out);
}
function vodCats(kind) {
  var d = A.data; if (!d) return [];
  return [{ id: 'all', name: kind === 'movies' ? 'All movies' : 'All series', n: d[kind].length }, { id: 'fav', name: 'Favorites', icon: 'star' }].concat(d.groups[kind].map(function (g) { return { id: 'g:' + g.name, name: g.name, n: g.n }; }));
}
function vodItems(kind) {
  var st = A.vod[kind], cat = vodCats(kind)[st.cat]; if (!cat) return [];
  var key = kind + '|' + cat.id + '|' + st.sort;
  if (A.memo[key]) return A.memo[key];
  var L = A.data[kind], out;
  if (cat.id === 'all') out = L.slice();
  else if (cat.id === 'fav') { var f = favList(); out = f.map(function (k) { return A.byKey[k]; }).filter(function (x) { return x && x.k.charAt(0) === (kind === 'movies' ? 'm' : 's'); }); }
  else { var g = cat.id.slice(2); out = L.filter(function (m) { return m.g === g; }); }
  if (st.sort === 'az') out.sort(function (a, b) { return a.n.localeCompare(b.n); });
  else if (st.sort === 'rating') out.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });
  else if (st.sort === 'year') out.sort(function (a, b) { return (b.year || 0) - (a.year || 0); });
  else if (out.length && out[0].added !== undefined) out.sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
  return (A.memo[key] = out);
}

/* ---------- shell: nav, top bar, hints ---------- */
var NAV = [['home', 'Home', 'home'], ['live', 'Live TV', 'tv'], ['movies', 'Movies', 'film'], ['series', 'Series', 'series'], ['favs', 'Favorites', 'star'], ['search', 'Search', 'search']];
var TITLES = { welcome: 'Welcome', home: 'Home', live: 'Live TV', movies: 'Movies', series: 'Series', favs: 'Favorites', search: 'Search', settings: 'Playlists & settings' };
function renderNav() {
  $('#nav').innerHTML = '<div class="brand"><div class="logo">' + ic('play') + '</div><b>Reel TV</b></div>' +
    NAV.map(function (n) { return '<div class="nav-item f ' + (A.screen === n[0] ? 'on' : '') + '" data-f data-go="' + n[0] + '" data-key="go-' + n[0] + '">' + ic(n[2]) + '<span>' + n[1] + '</span></div>'; }).join('') +
    '<div class="nav-spacer"></div><div class="nav-item f ' + (A.screen === 'settings' ? 'on' : '') + '" data-f data-go="settings" data-key="go-settings">' + ic('gear') + '<span>Playlists & settings</span></div>';
}
function renderTop() {
  var d = new Date();
  $('#topbar').innerHTML = '<h1>' + TITLES[A.screen] + '</h1>' +
    (A.pl ? '<div class="chip glassy f" data-f data-act="switch" data-key="switch">' + ic(plIcon(A.pl)) + esc(A.pl.name) + '</div>' : '') +
    (A.screen === 'live' && A.data ? '<div class="seg"><div class="s f ' + (A.liveView === 'list' ? 'on' : '') + '" data-f data-act="lv-list" data-key="lv-list">Channels</div><div class="s f ' + (A.liveView === 'guide' ? 'on' : '') + '" data-f data-act="lv-guide" data-key="lv-guide">TV guide</div></div>' : '') +
    '<div class="clock">' + d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + hm(d) + '</div>';
}
function renderHints() {
  $('#hints').innerHTML = '<span class="key"><span class="kbd">OK</span> Open</span><span class="key"><span class="kbd">BACK</span> Close / back</span>' +
    '<span class="key"><span class="dot" style="background:#EF4444"></span> Favorite</span><span class="key"><span class="dot" style="background:#22C55E"></span> Search</span>' +
    '<span class="key"><span class="dot" style="background:#EAB308"></span> TV guide</span><span class="key"><span class="dot" style="background:#3B82F6"></span> Next playlist</span>' +
    '<span class="status" id="status" style="margin-left:auto"></span>';
  setStatus(A.status, A.statusSpin);
}
var navZone = UI.reg('nav', new Buttons($('#nav'), { nav: { right: function () { return A.entry; } }, onAct: act }));
var topZone = UI.reg('top', new Buttons($('#topbar'), { nav: { down: function () { return A.entry; }, left: 'nav' }, onAct: act }));
(function () {
  var f = navZone.onFocus, b = navZone.blur;
  navZone.onFocus = function (o) { $('#nav').classList.add('open'); var on = $('#nav .on'); f.call(this, on && !this.at ? { el: on } : o); };
  navZone.blur = function () { $('#nav').classList.remove('open'); b.call(this); };
})();

/* ---------- screens ---------- */
function show(name, opts) {
  opts = opts || {};
  if (!A.pls.length && name !== 'settings') name = 'welcome';
  if (Player.mode === 'mini' && (name !== 'live' || A.liveView !== 'list')) Player.stop();
  A.screen = name;
  [].forEach.call(document.querySelectorAll('.screen'), function (s) { s.classList.toggle('on', s.id === 's-' + name); });
  renderNav(); renderTop(); renderHints();
  SCREENS[name].build(opts);
  if (opts.focus !== false) { A.navFallback = !UI.focus(A.entry, { reset: true }); if (A.navFallback) UI.focus('nav'); }
}
function refreshScreen(soft) {
  if (!A.screen) return;
  var keep = UI.cur && UI.cur.name, keepKey = UI.cur && UI.cur.at && UI.cur.at.dataset ? UI.cur.at.dataset.key : '';
  renderTop();
  if (soft && SCREENS[A.screen].soft) return SCREENS[A.screen].soft();
  SCREENS[A.screen].build({ refresh: true });
  if (document.body.classList.contains('panel-open')) return;
  if (A.navFallback && UI.focus(A.entry, { reset: true })) { A.navFallback = false; return; }
  if (keep && UI.zones[keep] && UI.zones[keep].canFocus()) {
    var z = UI.zones[keep]; UI.cur = z; z.active = true;
    if (z.el && z.items && !z.at && keepKey) z.at = z.el.querySelector('[data-key="' + keepKey.replace(/"/g, '\\"') + '"]');
    z.refresh();
  }
  else UI.focus(A.entry) || UI.focus('nav');
}
function loadingHtml() {
  if (A.pl && A.pl.err && !A.data) return '<div class="empty">' + ic('x') + '<b>Could not load “' + esc(A.pl.name) + '”</b>' + esc(A.pl.err) + '<div class="btns" style="margin-top:16px"><div class="btn pri f" data-f data-act="reload">' + ic('refresh') + ' Try again</div><div class="btn f" data-f data-go="settings">Playlists</div></div></div>';
  return '<div class="empty"><span class="spin" style="width:70px;height:70px;border-width:6px"></span>' + esc(A.status || 'Loading…') + '</div>';
}

var SCREENS = {};
SCREENS.welcome = {
  build: function () {
    var el = $('#s-welcome');
    el.innerHTML = '<div class="welcome"><div class="qr glassy" id="w-qr"></div><div><h2>Add your IPTV<br>with your phone</h2><p>Scan the code with your phone camera. A page opens where you paste the M3U link or type the Xtream login. It appears here by itself.</p>' +
      '<ol><li>Phone on the same Wi-Fi as this TV</li><li>Scan the code, fill in the page, tap <b>Send to TV</b></li></ol><div class="url" id="w-url"></div>' +
      '<div class="btns" style="margin-top:30px"><div class="btn pri f" data-f data-act="add" data-key="w-add">' + ic('plus') + ' Type it on the TV instead</div></div></div></div>';
    pairInto('m3u', $('#w-qr'), $('#w-url'));
    A.entry = UI.reg('welcome', new Buttons(el, { nav: { left: 'nav', up: 'top' }, onAct: act })).name;
  }
};

SCREENS.home = {
  build: function () {
    var el = $('#s-home');
    A.entry = 'home';
    if (!A.data) { el.innerHTML = loadingHtml(); UI.reg('home', new Buttons(el, { nav: { left: 'nav', up: 'top' }, onAct: act })); return; }
    var d = A.data, cont = continueList(), favCh = favList().map(function (k) { return A.byKey[k]; }).filter(function (x) { return x && x.k.charAt(0) === 'l'; }).slice(0, 14), rec = recentList().filter(function (x) { return x.k.charAt(0) === 'l'; }).slice(0, 14);
    var html = '<div class="home scroll-y"><div class="hero-tiles">' +
      '<div class="tile primary glassy f" data-f data-go="live" data-key="t-live"><div class="ic">' + ic('tv') + '</div><span class="big">' + num(d.live.length) + ' channels</span><div><h2>Live TV</h2><p>By region · TV guide</p></div></div>' +
      '<div class="tile glassy f" data-f data-go="movies" data-key="t-mov"><div class="ic">' + ic('film') + '</div><span class="big">' + num(d.movies.length) + '</span><div><h2>Movies</h2><p>' + num(d.groups.movies.length) + ' categories</p></div></div>' +
      '<div class="tile glassy f" data-f data-go="series" data-key="t-ser"><div class="ic">' + ic('series') + '</div><span class="big">' + num(d.series.length) + '</span><div><h2>Series</h2><p>Seasons & episodes</p></div></div></div>' +
      '<div class="small-tiles">' +
      '<div class="stile glassy f" data-f data-go="favs" data-key="s-fav">' + ic('star') + '<div>Favorites<small>' + favList().length + ' saved</small></div></div>' +
      '<div class="stile glassy f" data-f data-act="guide" data-key="s-guide">' + ic('grid') + '<div>TV guide<small>Now & next</small></div></div>' +
      '<div class="stile glassy f" data-f data-go="search" data-key="s-search">' + ic('search') + '<div>Search<small>Everything at once</small></div></div>' +
      '<div class="stile glassy f" data-f data-go="settings" data-key="s-pl">' + ic('list') + '<div>Playlists<small>' + A.pls.length + ' added · add with phone</small></div></div></div>';
    if (cont.length) html += '<div class="shelf"><h3>Continue watching</h3><div class="strip">' + cont.map(function (r) {
      return '<div class="poster wide f" data-f data-act="cont" data-k="' + esc(r.sk || r.k) + '" data-key="c-' + esc(r.k) + '"><div class="art" style="' + artBg(r.n) + '">' + (r.img ? '<img src="' + esc(r.img) + '" onerror="this.remove()">' : '') + '<b>' + esc(r.n) + '</b><div class="prog bar"><i style="width:' + (r.d ? r.t / r.d * 100 : 0) + '%"></i></div></div><div class="meta">' + esc(r.label ? r.label + ' · ' : '') + (r.d ? dur(r.d - r.t) + ' left' : '') + '</div></div>';
    }).join('') + '</div></div>';
    if (favCh.length) html += '<div class="shelf"><h3>Favorite channels</h3><div class="strip">' + favCh.map(chCard).join('') + '</div></div>';
    if (rec.length) html += '<div class="shelf"><h3>Recently watched</h3><div class="strip">' + rec.map(chCard).join('') + '</div></div>';
    if (!cont.length && !favCh.length && !rec.length) html += '<div class="shelf"><h3>Tip <small>Press the red button on any channel, movie or show to add it to Favorites.</small></h3></div>';
    el.innerHTML = html + '</div>';
    UI.reg('home', new Buttons(el, { nav: { left: 'nav', up: 'top' }, onAct: act }));
  }
};
function chCard(c) {
  var nn = nowNext(c);
  return '<div class="ch-card glassy f" data-f data-act="ch" data-k="' + esc(c.k) + '" data-fav="' + esc(c.k) + '" data-key="ch-' + esc(c.k) + '"><div class="top">' + logoHtml(c.n, c.logo) + '<div style="min-width:0"><b>' + esc(c.n) + '</b><div class="now">' + esc(nn.now ? nn.now[2] : c.g) + '</div></div></div><div class="bar"><i style="width:' + pct(nn.now) + '%"></i></div></div>';
}

/* Live TV */
SCREENS.live = {
  build: function (o) {
    var el = $('#s-live');
    if (!A.data) { el.innerHTML = loadingHtml(); A.entry = UI.reg('live-x', new Buttons(el, { nav: { left: 'nav', up: 'top' }, onAct: act })).name; return; }
    if (A.liveView === 'guide') return this.guide(o);
    el.innerHTML = '<div class="cols"><div class="col glassy" style="width:380px"><div class="col-h"><span>Regions & groups</span></div><div id="lv-cats"></div></div>' +
      '<div class="col glassy grow"><div class="col-h"><span id="lv-name"></span><span id="lv-count"></span></div><div id="lv-chans"></div></div>' +
      '<div class="col glassy" style="width:700px;padding:22px" id="lv-side"></div></div>';
    var cats = UI.reg('lv-cats', new VList($('#lv-cats'), {
      rowH: 62, gap: 6, count: function () { return A.liveCats.length; }, skip: function (i) { return !!A.liveCats[i].head; },
      cls: function (i) { return A.liveCats[i].head ? 'cat head' : 'cat f'; },
      render: function (i) { var c = A.liveCats[i]; if (c.head) return esc(c.head); var n = c.id === 'fav' ? favList().length : c.id === 'recent' ? recentList().length : c.n; return (c.flag ? '<span class="flag">' + esc(c.flag) + '</span>' : c.icon ? ic(c.icon) : '') + '<span class="t">' + esc(c.name) + '</span><span class="n">' + (n != null ? num(n) : '') + '</span>'; },
      onChange: function (i) { clearTimeout(cats.t); cats.t = setTimeout(function () { A.liveCat = i; chans.idx = 0; chans.top = 0; SCREENS.live.head(); chans.draw(); SCREENS.live.side(); }, 180); },
      onEnter: function () { UI.focus('lv-chans'); },
      nav: { left: 'nav', right: 'lv-chans', up: 'top' }
    }));
    var chans = UI.reg('lv-chans', new VList($('#lv-chans'), {
      rowH: 92, gap: 6, cls: 'row f', count: function () { return SCREENS.live.items().length; },
      render: function (i) {
        var c = SCREENS.live.items()[i], nn = nowNext(c);
        return '<span class="num">' + (c.num || i + 1) + '</span>' + logoHtml(c.n, c.logo) + '<div class="info"><b><span>' + esc(c.n) + '</span></b><div class="now">' + (nn.now ? hm(nn.now[0]) + ' · ' + esc(nn.now[2]) : esc(c.g)) + '</div><div class="bar"><i style="width:' + pct(nn.now) + '%"></i></div></div>' + (isFav(c.k) ? ic('star', 'class="star"') : '');
      },
      onChange: function () { SCREENS.live.side(); SCREENS.live.queuePreview(); },
      onEnter: function (i) { var c = SCREENS.live.items()[i]; if (c) openPanel('ch', c.k); },
      item: function (i) { var c = SCREENS.live.items()[i]; return c ? { fav: c.k } : null; },
      matchY: true, nav: { left: 'lv-cats', right: 'lv-side', up: 'top' }
    }));
    UI.reg('lv-side', new Buttons($('#lv-side'), { nav: { left: 'lv-chans', up: 'top' }, onAct: act }));
    var ci = A.liveCat; if (A.liveCats[ci] && A.liveCats[ci].head) ci++;
    cats.idx = ci; cats.draw(); this.head();
    if (o.refresh) { chans.draw(); }
    else {
      // Start on the last channel if possible
      var items = this.items(), last = items.findIndex ? items.findIndex(function (c) { return c.k === Prefs.d.lastChKey; }) : -1;
      chans.idx = last > 0 ? last : 0; chans.draw();
    }
    this.side();
    if (!o.refresh) this.queuePreview();
    A.entry = this.items().length ? 'lv-chans' : 'lv-cats';
  },
  items: function () { return liveItems(A.liveCats[A.liveCat]); },
  head: function () {
    var c = A.liveCats[A.liveCat], n = this.items().length;
    $('#lv-name').textContent = c ? c.name : ''; $('#lv-count').textContent = num(n) + ' channels';
  },
  cur: function () { var z = UI.zones['lv-chans']; return z ? this.items()[z.idx] : null; },
  side: function () {
    var side = $('#lv-side'); if (!side) return;
    var c = this.cur();
    if (!c) { side.innerHTML = '<div class="empty">' + ic('star') + (A.liveCats[A.liveCat] && A.liveCats[A.liveCat].id === 'fav' ? 'No favorite channels yet.<br>Press the red button on a channel to add it.' : 'Nothing here.') + '</div>'; return; }
    shortEpg(c);
    var nn = nowNext(c);
    side.innerHTML = '<div class="preview f" data-f data-act="watch" data-k="' + esc(c.k) + '" data-key="prev" id="lv-prev"><span class="tag live live-b">LIVE</span><div class="msg" id="lv-msg">' + (Prefs.d.preview ? '' : logoHtml(c.n, c.logo) + '<span>Press OK to watch</span>') + '</div><div class="ov">' + logoHtml(c.n, c.logo) + '<span class="n">' + esc(c.n) + '</span><span style="margin-left:auto;font-weight:500;font-size:18px;opacity:.85;white-space:nowrap">OK = full screen</span></div></div>' +
      '<div class="epg">' + progHtml('NOW', nn.now, true) + progHtml('NEXT', nn.next) + (nn.now || nn.next ? '' : '<div class="prog-item"><p>No TV guide for this channel.</p></div>') + '</div>';
    UI.zones['lv-side'].at = null;
    if (Player.mode === 'mini') Player.place();
  },
  queuePreview: function () {
    clearTimeout(this.pt);
    if (!Prefs.d.preview) { Player.stop(); return; }
    var self = this;
    this.pt = setTimeout(function () { var c = self.cur(); if (c && A.screen === 'live' && A.liveView === 'list' && !document.body.classList.contains('panel-open')) Player.play(c, { mini: true }); }, 900);
  },
  soft: function () { var z = UI.zones['lv-chans']; if (A.liveView === 'list' && z) { z.draw(); this.side(); } else if (UI.zones['lv-guide']) UI.zones['lv-guide'].draw(); },
  guide: function () {
    var el = $('#s-live'), span = 180 * 60000;
    el.innerHTML = '<div class="guide glassy"><div class="g-head"><div class="l" id="g-cat"></div><div class="g-times" id="g-times"></div></div><div id="lv-guide" style="flex:1"></div></div>';
    function ws() { var t = Date.now(); return t - t % (30 * 60000) - 30 * 60000 + A.guideOff * 30 * 60000; }
    function head() {
      var w = ws(), h = ''; for (var o = 0; o < 6; o++) h += '<span style="left:calc(' + (o / 6 * 100) + '% + 12px)">' + hm(w + o * 30 * 60000) + '</span>';
      $('#g-times').innerHTML = h; $('#g-cat').textContent = (A.liveCats[A.liveCat] || {}).name || '';
    }
    var items = function () { return SCREENS.live.items(); };
    var g = UI.reg('lv-guide', new VList($('#lv-guide'), {
      rowH: 88, gap: 0, cls: 'g-row f', count: function () { return items().length; },
      render: function (i) {
        var c = items()[i], w = ws(), p = progsOf(c) || [], t = Date.now(), h = '';
        p.forEach(function (x) {
          if (x[1] <= w || x[0] >= w + span) return;
          var l = Math.max(0, (x[0] - w) / span * 100), r = Math.min(100, (x[1] - w) / span * 100);
          h += '<div class="g-p ' + (t >= x[0] && t < x[1] ? 'now' : '') + '" style="left:calc(' + l + '% + 4px);width:calc(' + (r - l) + '% - 8px)"><b>' + esc(x[2]) + '</b><small>' + hm(x[0]) + ' – ' + hm(x[1]) + '</small></div>';
        });
        if (!p.length) { shortEpg(c); h = '<div class="g-none">No guide for this channel</div>'; }
        var nl = (t - w) / span * 100;
        return '<div class="g-ch">' + logoHtml(c.n, c.logo) + '<span>' + esc(c.n) + '</span></div><div class="g-progs">' + (nl >= 0 && nl <= 100 ? '<div class="g-nowline" style="left:' + nl + '%"></div>' : '') + h + '</div>';
      },
      side: function (dir) {
        if (dir === 'right') { A.guideOff = Math.min(A.guideOff + 1, 20); head(); g.draw(); return true; }
        if (dir === 'left' && A.guideOff > 0) { A.guideOff--; head(); g.draw(); return true; }
        return false;
      },
      onEnter: function (i) { var c = items()[i]; if (c) openPanel('ch', c.k); },
      item: function (i) { var c = items()[i]; return c ? { fav: c.k } : null; },
      nav: { left: 'nav', up: 'top' }
    }));
    head();
    var last = items().findIndex(function (c) { return c.k === Prefs.d.lastChKey; }); g.idx = last > 0 ? last : 0; g.draw();
    A.entry = items().length ? 'lv-guide' : 'top';
  }
};
function progHtml(label, p, bar) {
  if (!p) return '';
  return '<div class="prog-item"><div class="t"><span class="tag ' + (label === 'NOW' ? 'live' : '') + '">' + label + '</span>' + hm(p[0]) + ' – ' + hm(p[1]) + '</div><b>' + esc(p[2]) + '</b>' + (bar ? '<div class="bar" style="margin:10px 0"><i style="width:' + pct(p) + '%"></i></div>' : '') + (p[3] ? '<p>' + esc(p[3]) + '</p>' : '') + '</div>';
}

/* Movies / Series */
function vodScreen(kind) {
  return {
    build: function (o) {
      var el = $('#s-' + kind), st = A.vod[kind];
      if (!A.data) { el.innerHTML = loadingHtml(); A.entry = UI.reg(kind + '-x', new Buttons(el, { nav: { left: 'nav', up: 'top' }, onAct: act })).name; return; }
      el.innerHTML = '<div class="cols"><div class="col glassy" style="width:380px"><div class="col-h"><span>Categories</span></div><div id="vd-cats-' + kind + '"></div></div>' +
        '<div class="vod-main"><div class="vod-top"><div class="seg" id="vd-sort-' + kind + '">' + [['added', 'Recently added'], ['az', 'A–Z'], ['rating', 'Rating'], ['year', 'Year']].map(function (s) { return '<div class="s f ' + (st.sort === s[0] ? 'on' : '') + '" data-f data-act="sort" data-kind="' + kind + '" data-sort="' + s[0] + '" data-key="sort-' + s[0] + '">' + s[1] + '</div>'; }).join('') + '</div><span class="count" id="vd-count-' + kind + '"></span></div><div id="vd-grid-' + kind + '" style="flex:1"></div></div></div>';
      var cats = vodCats(kind), self = this;
      var cz = UI.reg(kind + '-cats', new VList($('#vd-cats-' + kind), {
        rowH: 62, gap: 6, cls: 'cat f', count: function () { return cats.length; },
        render: function (i) { var c = cats[i]; var n = c.id === 'fav' ? favList().filter(function (k) { return k.charAt(0) === (kind === 'movies' ? 'm' : 's'); }).length : c.n; return (c.icon ? ic(c.icon) : '') + '<span class="t">' + esc(c.name) + '</span><span class="n">' + num(n) + '</span>'; },
        onChange: function (i) { clearTimeout(cz.t); cz.t = setTimeout(function () { st.cat = i; grid.idx = 0; grid.top = 0; grid.draw(); self.count(); }, 180); },
        onEnter: function () { UI.focus(kind + '-grid'); },
        nav: { left: 'nav', right: kind + '-grid', up: 'top' }
      }));
      UI.reg(kind + '-sort', new Buttons($('#vd-sort-' + kind), { nav: { left: kind + '-cats', down: kind + '-grid', up: 'top' }, onAct: act }));
      var grid = UI.reg(kind + '-grid', new VGrid($('#vd-grid-' + kind), {
        cellW: 220, cellH: 392, gapX: 30, gapY: 22, pad: 10, cls: 'poster f', count: function () { return vodItems(kind).length; },
        render: function (i) { return posterInner(vodItems(kind)[i]); },
        empty: function () { return '<div class="empty" style="position:static">' + ic(kind === 'movies' ? 'film' : 'series') + (cats[st.cat] && cats[st.cat].id === 'fav' ? 'No favorites here yet. Press the red button on a poster to add it.' : 'Nothing in this category.') + '</div>'; },
        onEnter: function (i) { var m = vodItems(kind)[i]; if (m) openPanel(kind === 'movies' ? 'mv' : 'sh', m.k); },
        item: function (i) { var m = vodItems(kind)[i]; return m ? { fav: m.k } : null; },
        nav: { left: kind + '-cats', up: kind + '-sort' }
      }));
      cz.idx = st.cat; cz.draw(); if (!o.refresh) { grid.idx = 0; } grid.draw(); this.count();
      A.entry = grid.count() ? kind + '-grid' : kind + '-cats';
    },
    count: function () { $('#vd-count-' + kind).textContent = num(vodItems(kind).length) + ' shown'; },
    soft: function () { var g = UI.zones[kind + '-grid']; if (g) g.draw(); }
  };
}
function posterInner(m) {
  if (!m) return '';
  var meta = [m.year || '', m.rating ? '★ ' + (Math.round(m.rating * 10) / 10) : '', m.eps ? m.eps.length + ' episodes' : ''].filter(Boolean).join(' · ');
  return '<div class="art" style="' + artBg(m.n) + '">' + (m.poster ? '<img src="' + esc(m.poster) + '" alt="" onload="this.parentNode.classList.add(\'loaded\')" onerror="this.remove()">' : '') + (m.q ? '<span class="q">' + m.q + '</span>' : '') + (isFav(m.k) ? '<span class="fav">' + ic('star') + '</span>' : '') + '<b>' + esc(m.n) + '</b></div><div class="name">' + esc(m.n) + '</div><div class="meta">' + esc(meta || m.g) + '</div>';
}
SCREENS.movies = vodScreen('movies');
SCREENS.series = vodScreen('series');

/* Favorites */
SCREENS.favs = {
  build: function () {
    var el = $('#s-favs');
    if (!A.data) { el.innerHTML = loadingHtml(); A.entry = UI.reg('favs-x', new Buttons(el, { nav: { left: 'nav', up: 'top' }, onAct: act })).name; return; }
    var tabs = [['live', 'Channels'], ['movies', 'Movies'], ['series', 'Series']], pre = { live: 'l', movies: 'm', series: 's' };
    el.innerHTML = '<div style="display:flex;flex-direction:column;height:100%"><div class="vod-top"><div class="seg" id="fv-tabs">' + tabs.map(function (t) { return '<div class="s f ' + (A.favTab === t[0] ? 'on' : '') + '" data-f data-act="favtab" data-tab="' + t[0] + '" data-key="ft-' + t[0] + '">' + t[1] + '</div>'; }).join('') + '</div></div><div id="fv-grid" style="flex:1"></div></div>';
    var items = function () { return favList().map(function (k) { return A.byKey[k]; }).filter(function (x) { return x && x.k.charAt(0) === pre[A.favTab]; }); };
    var isCh = A.favTab === 'live';
    UI.reg('fv-tabs', new Buttons($('#fv-tabs'), { nav: { left: 'nav', down: 'fv-grid', up: 'top' }, onAct: act }));
    UI.reg('fv-grid', new VGrid($('#fv-grid'), {
      cellW: isCh ? 300 : 220, cellH: isCh ? 170 : 392, gapX: isCh ? 24 : 30, gapY: 22, pad: 10, cls: isCh ? 'ch-card glassy f' : 'poster f', count: function () { return items().length; },
      render: function (i) { var x = items()[i]; if (isCh) { var nn = nowNext(x); return '<div class="top">' + logoHtml(x.n, x.logo) + '<div style="min-width:0"><b>' + esc(x.n) + '</b><div class="now">' + esc(nn.now ? nn.now[2] : x.g) + '</div></div></div><div class="bar"><i style="width:' + pct(nn.now) + '%"></i></div>'; } return posterInner(x); },
      empty: function () { return '<div class="empty" style="position:static;height:600px">' + ic('star') + 'Nothing here yet. Press the red button on anything to save it.</div>'; },
      onEnter: function (i) { var x = items()[i]; if (x) openPanel(isCh ? 'ch' : A.favTab === 'movies' ? 'mv' : 'sh', x.k); },
      item: function (i) { var x = items()[i]; return x ? { fav: x.k } : null; },
      nav: { left: 'nav', up: 'fv-tabs' }
    })).draw();
    A.entry = UI.zones['fv-grid'].count() ? 'fv-grid' : 'fv-tabs';
  },
  soft: function () { var g = UI.zones['fv-grid']; if (g) g.draw(); }
};

/* Search */
SCREENS.search = {
  q: '',
  build: function () {
    var el = $('#s-search'), self = this;
    el.innerHTML = '<div class="field glassy search-box f" data-f data-act="typeq" data-key="q">' + ic('search') + '<input id="q" placeholder="Search channels, movies and series…" value="' + esc(this.q) + '"></div><div class="scroll-y" id="sr" style="height:calc(100% - 110px)"></div>';
    var input = $('#q');
    input.addEventListener('input', function () { clearTimeout(self.t); self.t = setTimeout(function () { self.q = input.value; self.results(); }, 350); });
    input.addEventListener('keydown', function (e) { if (e.keyCode === 13) { input.blur(); self.q = input.value; self.results(); } });
    this.results();
    A.entry = UI.reg('search', new Buttons(el, { nav: { left: 'nav', up: 'top' }, onAct: act, first: '[data-key="q"]' })).name;
  },
  results: function () {
    var box = $('#sr'); if (!box) return;
    var q = this.q.trim().toLowerCase();
    if (!A.data) { box.innerHTML = loadingHtml(); return; }
    if (q.length < 2) { box.innerHTML = '<div class="empty" style="height:600px">' + ic('search') + 'Type at least 2 letters. Press OK on the box to open the keyboard.</div>'; return; }
    function find(list) { var out = []; for (var i = 0; i < list.length && out.length < 30; i++) if (list[i].n.toLowerCase().indexOf(q) >= 0) out.push(list[i]); return out; }
    var ch = find(A.data.live), mv = find(A.data.movies), sh = find(A.data.series), h = '';
    if (ch.length) h += '<div class="shelf"><h3 style="margin-top:0">Channels <small>' + ch.length + (ch.length === 30 ? '+' : '') + '</small></h3><div class="strip">' + ch.map(chCard).join('') + '</div></div>';
    [[mv, 'Movies', 'mv'], [sh, 'Series', 'sh']].forEach(function (g) {
      if (g[0].length) h += '<div class="shelf"><h3>' + g[1] + ' <small>' + g[0].length + (g[0].length === 30 ? '+' : '') + '</small></h3><div class="strip">' + g[0].map(function (m) { return '<div class="poster f" data-f data-act="' + g[2] + '" data-k="' + esc(m.k) + '" data-fav="' + esc(m.k) + '" data-key="r-' + esc(m.k) + '">' + posterInner(m) + '</div>'; }).join('') + '</div></div>';
    });
    box.innerHTML = h || '<div class="empty" style="height:600px">' + ic('search') + 'Nothing found for “' + esc(this.q) + '”.</div>';
    box.scrollTop = 0;
  },
  soft: function () {}
};

/* Settings */
var THEMES = [['cinema', 'Cinema', 'Reel dark · rose'], ['glass', 'Liquid Glass', 'Frosted over wallpaper'], ['oled', 'OLED Black', 'True black · amber'], ['light', 'Daylight', 'For bright rooms']];
var SWATCH = { cinema: 'linear-gradient(135deg,#2a2a2e,#0b0b0d 60%,#E11D48 140%)', glass: 'radial-gradient(at 20% 20%,#7C3AED,transparent 60%),radial-gradient(at 90% 40%,#E11D48,transparent 55%),#0B1020', oled: 'linear-gradient(135deg,#000 60%,#F59E0B 160%)', light: 'linear-gradient(135deg,#F2F2F7,#D9D9E0)' };
SCREENS.settings = {
  build: function () {
    var el = $('#s-settings'), P = Prefs.d;
    var srcs = A.pls.map(function (p) {
      var st = p.err ? '<span class="no">● Failed</span><br>' + esc(p.err.slice(0, 40)) : p.ok ? '<span class="ok">● Working</span><br>Updated ' + ago(p.at) : '○ Not loaded yet';
      var counts = p.counts ? num(p.counts[0]) + ' live · ' + num(p.counts[1]) + ' movies · ' + num(p.counts[2]) + ' series' : plKind(p);
      return '<div class="src f ' + (A.pl && A.pl.id === p.id ? 'on' : '') + '" data-f data-act="pl" data-id="' + p.id + '" data-key="pl-' + p.id + '"><div class="ic">' + ic(plIcon(p)) + '</div><div class="tx"><b>' + esc(p.name) + (A.pl && A.pl.id === p.id ? ' <span class="tag">IN USE</span>' : '') + '</b><p>' + esc(plKind(p)) + ' · ' + counts + '</p></div><div class="st">' + st + '</div></div>';
    }).join('');
    var tg = function (on) { return '<div class="tgl ' + (on ? 'on' : '') + '"></div>'; };
    el.innerHTML = '<div class="settings">' +
      '<div class="card glassy scroll-y" style="flex:1"><h3>' + ic('list') + ' Playlists</h3>' + srcs +
      '<div class="src add-src f" data-f data-act="add" data-key="add">' + ic('phone') + ' Add playlist — scan with your phone, or type it here</div>' +
      '<h3 style="margin-top:30px">' + ic('clock') + ' TV guide</h3>' +
      '<div class="opt f" data-f data-act="epg-now" data-key="epg">Update the TV guide now <span>' + (A.pl && A.pl.epgAt ? num(A.pl.epgCount || 0) + ' channels · ' + ago(A.pl.epgAt) : A.data && A.data.epgUrl ? 'Not loaded yet' : 'This playlist has no guide link') + '</span></div>' +
      '<div class="opt f" data-f data-act="tg" data-pref="hideEmpty" data-key="hideEmpty">Hide channels with no guide ' + tg(P.hideEmpty) + '</div>' +
      '<h3 style="margin-top:30px">' + ic('phone') + ' About</h3>' +
      '<div class="opt">Reel TV <span>' + VERSION + ' · ' + (Bridge.ok ? 'phone page ready' : 'phone page not running') + '</span></div></div>' +
      '<div class="card glassy scroll-y" style="width:660px"><h3>' + ic('grid') + ' Look</h3><div class="themes">' +
      THEMES.map(function (t) { return '<div class="th f ' + (P.theme === t[0] ? 'on' : '') + '" data-f data-act="theme" data-v="' + t[0] + '" data-key="th-' + t[0] + '" style="background:' + SWATCH[t[0]] + ';' + (t[0] === 'light' ? 'color:#1C1C1E;text-shadow:none' : '') + '">' + t[1] + '<small>' + t[2] + '</small></div>'; }).join('') + '</div>' +
      (P.theme === 'glass' ? '<span class="lbl">Wallpaper</span><div class="walls">' + ['aurora', 'sunset', 'ocean', 'forest', 'night'].map(function (w) { return '<div class="wall f ' + (P.wall === w ? 'on' : '') + '" data-f data-act="wall" data-v="' + w + '" data-wall="' + w + '" data-key="w-' + w + '" style="background:var(--wall)"></div>'; }).join('') + '</div>' : '') +
      '<h3 style="margin-top:28px">' + ic('tv') + ' Playback</h3>' +
      '<div class="opt f" data-f data-act="tg" data-pref="preview" data-key="preview">Preview channel in Live TV ' + tg(P.preview) + '</div>' +
      '<div class="opt f" data-f data-act="fmt" data-key="fmt">Live stream format (Xtream) <span>' + (P.liveFmt === 'ts' ? 'MPEG-TS (.ts)' : 'HLS (.m3u8)') + '</span></div>' +
      '<div class="opt f" data-f data-act="tg" data-pref="lastCh" data-key="lastCh">Open last channel on start ' + tg(P.lastCh) + '</div>' +
      '</div></div>';
    A.entry = UI.reg('settings', new Buttons(el, { nav: { left: 'nav', up: 'top' }, onAct: act })).name;
  }
};

/* ---------- phone pairing ---------- */
function pairInto(type, qrEl, urlEl) {
  if (!Bridge.ok) { qrEl.innerHTML = ''; qrEl.style.display = 'none'; if (urlEl) urlEl.textContent = 'Phone adding is not available right now (the Reel TV helper did not start). Type it on the TV instead.'; return; }
  var use = function (p) {
    if (!p.url) { qrEl.style.display = 'none'; if (urlEl) urlEl.textContent = 'The TV is not on a network. Connect it to Wi-Fi or a cable first.'; return; }
    var u = p.url + (type && type !== 'm3u' ? '&type=' + type : '');
    qrEl.style.display = ''; qrEl.innerHTML = QR.svg(u, '#111', '#fff'); if (urlEl) urlEl.textContent = u.replace(/^http:\/\//, '');
  };
  if (A.pair && Date.now() - A.pair.at < 10 * 60000) return use(A.pair);
  Bridge.post('/api/pair').then(function (p) { p.at = Date.now(); A.pair = p; use(p); }).catch(function () { qrEl.style.display = 'none'; if (urlEl) urlEl.textContent = 'Could not make a code. Type it on the TV instead.'; });
}
function listenPhone() {
  if (!Bridge.ok) return;
  Bridge.get('/api/events?since=' + A.lastEv).then(function (r) {
    (r.events || []).forEach(function (ev) { if (ev.type === 'playlist') { A.pair = null; addPlaylist(ev.data, true); } });
    A.lastEv = r.last || A.lastEv;
    listenPhone();
  }).catch(function () { setTimeout(listenPhone, 3000); });
}

/* ---------- side panel ---------- */
var panelZone = UI.reg('panel', new Buttons($('#panel'), { onAct: act, first: '.btn.pri' }));
function openPanel(kind, key, opts) {
  opts = opts || {};
  if (opts.focusKey === 'close') opts.focusKey = null;
  if (!document.body.classList.contains('panel-open')) A.back = UI.cur ? UI.cur.name : A.entry;
  if (Player.mode === 'mini' && kind !== 'ch') Player.stop();
  A.panel = { kind: kind, key: key, season: opts.season };
  var h = '<div class="p-close f" data-f data-act="close" data-key="close">' + ic('x') + '</div>';
  var P = PANELS[kind](key, opts);
  $('#panel').innerHTML = h + P;
  document.body.classList.add('panel-open');
  panelZone.at = null;
  UI.focus('panel', { el: opts.focusKey ? $('#panel [data-key="' + opts.focusKey + '"]') : null, reset: true });
}
function closePanel(silent) {
  if (!document.body.classList.contains('panel-open')) return;
  document.body.classList.remove('panel-open'); A.panel = null;
  if (!silent) UI.focus(A.back) || UI.focus(A.entry) || UI.focus('nav');
  if (A.screen === 'live' && A.liveView === 'list' && !silent) SCREENS.live.queuePreview();
}
var PANELS = {
  ch: function (k) {
    var c = A.byKey[k]; if (!c) return '';
    shortEpg(c);
    var nn = nowNext(c), fav = isFav(k);
    return '<div class="p-hero"><div class="pic" style="' + artBg(c.n) + '"></div><div class="ttl"><div style="display:flex;gap:16px;align-items:center;margin-bottom:12px">' + logoHtml(c.n, c.logo) + '<span class="tag live">LIVE</span></div><h2>' + esc(c.n) + '</h2><div class="m">' + (c.num ? c.num + ' · ' : '') + esc(c.g) + '</div></div></div>' +
      '<div class="p-body"><div class="btns"><div class="btn pri f" data-f data-act="watch" data-k="' + esc(k) + '" data-key="watch">' + ic('play') + ' Watch now</div><div class="btn f ' + (fav ? 'faved' : '') + '" data-f data-act="fav" data-k="' + esc(k) + '" data-key="fav">' + ic('star') + ' ' + (fav ? 'In favorites' : 'Add to favorites') + '</div></div>' +
      progHtml('NOW', nn.now, true) + progHtml('NEXT', nn.next) + progHtml('LATER', nn.later) + (nn.now || nn.next ? '' : '<div class="prog-item"><p>No TV guide for this channel.</p></div>') + '</div>';
  },
  mv: function (k) {
    var m = A.byKey[k]; if (!m) return '';
    var r = resumeOf(k), fav = isFav(k);
    if (A.pl.type === 'xtream' && m.src.xm && !m._info) {
      Xtream.vodInfo(A.pl, m.src.xm).then(function (inf) { m._info = (inf && inf.info) || {}; if (A.panel && A.panel.key === k) openPanel('mv', k, { focusKey: panelZone.at && panelZone.at.dataset.key }); }).catch(function () { m._info = {}; });
    }
    var inf = m._info || {};
    var meta = [m.q, m.year || (inf.releasedate || '').slice(0, 4), inf.duration || '', m.rating ? '★ ' + (Math.round(m.rating * 10) / 10) : '', inf.genre || m.g].filter(Boolean);
    return '<div class="p-hero"><div class="pic" style="' + artBg(m.n) + (inf.backdrop_path && inf.backdrop_path[0] ? ';background:url(' + esc(inf.backdrop_path[0]) + ') center/cover' : m.poster ? ';background:url(' + esc(m.poster) + ') center/cover' : '') + '"></div><div class="ttl"><h2>' + esc(m.n) + '</h2><div class="m">' + meta.map(esc).join(' · ') + '</div></div></div>' +
      '<div class="p-body"><div class="btns">' + (r ? '<div class="btn pri f" data-f data-act="play" data-k="' + esc(k) + '" data-from="' + r.t + '" data-key="resume">' + ic('play') + ' Resume ' + dur(r.t) + '</div><div class="btn f" data-f data-act="play" data-k="' + esc(k) + '" data-from="0" data-key="start">' + ic('history') + ' From start</div>' : '<div class="btn pri f" data-f data-act="play" data-k="' + esc(k) + '" data-from="0" data-key="play">' + ic('play') + ' Play</div>') +
      '<div class="btn ic-only f ' + (fav ? 'faved' : '') + '" data-f data-act="fav" data-k="' + esc(k) + '" data-key="fav">' + ic('star') + '</div></div>' +
      (inf.plot || inf.description ? '<p class="plot">' + esc(inf.plot || inf.description) + '</p>' : A.pl.type === 'xtream' && !m._info ? '<p class="plot">Loading details…</p>' : '') +
      '<dl class="kv">' + (inf.director ? '<dt>Director</dt><dd>' + esc(inf.director) + '</dd>' : '') + (inf.cast || inf.actors ? '<dt>Cast</dt><dd>' + esc(inf.cast || inf.actors) + '</dd>' : '') + '<dt>Category</dt><dd>' + esc(m.g) + '</dd><dt>Playlist</dt><dd>' + esc(A.pl.name) + '</dd></dl></div>';
  },
  sh: function (k, opts) {
    var s = A.byKey[k]; if (!s) return '';
    var fav = isFav(k), seasons = {}, list = [];
    if (A.pl.type === 'xtream' && s.src.xs && !s._eps) {
      Xtream.seriesInfo(A.pl, s.src.xs).then(function (inf) {
        var eps = [];
        Object.keys((inf && inf.episodes) || {}).forEach(function (sn) { (inf.episodes[sn] || []).forEach(function (e) { var info = e.info || {}, secs = +info.duration_secs || 0;
          eps.push({ s: +sn || +e.season || 1, e: +e.episode_num || 0, n: epTitle(e.title, e.episode_num), plot: info.plot, d: info.duration || (secs ? Math.round(secs / 60) + ' min' : ''), img: info.movie_image, src: { xe: e.id, ext: e.container_extension || 'mp4' } }); }); });
        eps.sort(function (a, b) { return a.s - b.s || a.e - b.e; }); s._eps = eps; s._info = (inf && inf.info) || {};
        if (A.panel && A.panel.key === k) openPanel('sh', k, { season: A.panel.season, focusKey: panelZone.at && panelZone.at.dataset.key });
      }).catch(function () { s._eps = []; });
    }
    var eps = s.eps || s._eps || [];
    eps.forEach(function (e) { if (!seasons[e.s]) { seasons[e.s] = 1; list.push(e.s); } });
    var season = opts.season || (list.length ? list[0] : 1);
    var lastEp = null; eps.forEach(function (e) { var r = resumeOf('e:' + epId(s, e)); if (r && (!lastEp || r.at > lastEp.r.at)) lastEp = { e: e, r: r }; });
    if (!opts.season && lastEp) season = lastEp.e.s;
    A.panel.season = season;
    var inf = s._info || {};
    var shown = eps.filter(function (e) { return e.s === season; });
    var cont = lastEp ? '<div class="btn pri f" data-f data-act="ep" data-i="' + eps.indexOf(lastEp.e) + '" data-key="cont">' + ic('play') + ' Continue S' + lastEp.e.s + ' · E' + lastEp.e.e + '</div>' : eps.length ? '<div class="btn pri f" data-f data-act="ep" data-i="0" data-key="cont">' + ic('play') + ' Play S' + eps[0].s + ' · E' + eps[0].e + '</div>' : '';
    return '<div class="p-hero" style="height:300px"><div class="pic" style="' + artBg(s.n) + (s.poster ? ';background:url(' + esc(s.poster) + ') center/cover' : '') + '"></div><div class="ttl"><h2>' + esc(s.n) + '</h2><div class="m">' + [s.year, list.length ? list.length + ' season' + (list.length > 1 ? 's' : '') : '', s.rating ? '★ ' + (Math.round(s.rating * 10) / 10) : '', inf.genre || s.g].filter(Boolean).map(esc).join(' · ') + '</div></div></div>' +
      '<div class="p-body"><div class="btns">' + cont + '<div class="btn ic-only f ' + (fav ? 'faved' : '') + '" data-f data-act="fav" data-k="' + esc(k) + '" data-key="fav">' + ic('star') + '</div></div>' +
      (inf.plot || s.plot ? '<p class="plot" style="-webkit-line-clamp:3">' + esc(inf.plot || s.plot) + '</p>' : '') +
      (list.length > 1 ? '<div class="seg" style="align-self:flex-start;max-width:100%;overflow:hidden">' + list.map(function (n) { return '<div class="s f ' + (n === season ? 'on' : '') + '" data-f data-act="season" data-s="' + n + '" data-key="season-' + n + '">Season ' + n + '</div>'; }).join('') + '</div>' : '') +
      '<div class="p-scroll"><div class="p-scroll-in">' + (eps.length ? shown.map(function (e) {
        var r = resumeOf('e:' + epId(s, e)), done = r && r.d && r.t > r.d * 0.95;
        return '<div class="ep f" data-f data-act="ep" data-i="' + eps.indexOf(e) + '" data-key="ep-' + e.s + '-' + e.e + '"><div class="th2" style="' + artBg(s.n + e.e) + (e.img ? ';background:url(' + esc(e.img) + ') center/cover' : '') + '">' + (r && r.d ? '<div class="bar" style="position:absolute;left:8px;right:8px;bottom:8px"><i style="width:' + Math.min(100, r.t / r.d * 100) + '%"></i></div>' : '') + '</div><div class="tx"><b>' + e.e + '. ' + esc(epTitle(e.n, e.e)) + '</b><p>' + [e.d || '', done ? 'Watched' : r ? dur(r.d - r.t) + ' left' : ''].filter(Boolean).map(esc).join(' · ') + '</p></div></div>';
      }).join('') : '<div class="help">' + (A.pl.type === 'xtream' && !s._eps ? 'Loading episodes…' : 'No episodes found.') + '</div>') + '</div></div></div>';
  },
  pl: function (id) {
    var p = A.pls.filter(function (x) { return x.id === id; })[0]; if (!p) return '';
    var inUse = A.pl && A.pl.id === p.id, i = p.info || {};
    return '<div class="p-body top"><h2>' + esc(p.name) + '</h2><dl class="kv"><dt>Type</dt><dd>' + plKind(p) + '</dd><dt>Address</dt><dd>' + esc(plAddr(p)) + '</dd>' +
      (p.type === 'xtream' ? '<dt>Username</dt><dd>' + esc(p.user) + '</dd>' : '') + (p.type === 'stalker' ? '<dt>MAC</dt><dd>' + esc(p.mac) + '</dd>' : '') +
      '<dt>Status</dt><dd>' + (p.err ? 'Failed: ' + esc(p.err) : p.ok ? 'Working · updated ' + ago(p.at) : 'Not loaded yet') + '</dd>' +
      (p.counts ? '<dt>Content</dt><dd>' + num(p.counts[0]) + ' live · ' + num(p.counts[1]) + ' movies · ' + num(p.counts[2]) + ' series</dd>' : '') +
      (i.exp ? '<dt>Account</dt><dd>Ends ' + new Date(i.exp).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + (i.max ? ' · ' + i.max + ' screens' : '') + '</dd>' : '') +
      '<dt>Login</dt><dd>Kept encrypted on this TV</dd></dl>' +
      '<div class="btns">' + (inUse ? '' : '<div class="btn pri f" data-f data-act="use" data-id="' + p.id + '" data-key="use">' + ic('play') + ' Use this playlist</div>') + '<div class="btn f ' + (inUse ? 'pri' : '') + '" data-f data-act="update" data-id="' + p.id + '" data-key="update">' + ic('refresh') + ' Update now</div></div>' +
      '<div class="btns"><div class="btn f danger" data-f data-act="remove" data-id="' + p.id + '" data-key="remove">' + ic('trash') + ' Remove</div></div></div>';
  },
  add: function () {
    var t = A.addType;
    var fields = {
      m3u: [['name', 'Name', 'My playlist'], ['url', 'M3U / M3U8 link', 'http://provider.tv/get.php?username=…'], ['epg', 'TV guide link (optional)', 'http://provider.tv/xmltv.php']],
      xtream: [['name', 'Name', 'My IPTV'], ['server', 'Server address', 'http://line.provider.tv:8080'], ['user', 'Username', ''], ['pass', 'Password', '']],
      stalker: [['name', 'Name', 'My portal'], ['portal', 'Portal address', 'http://portal.provider.tv/c/'], ['mac', 'MAC address', '00:1A:79:12:34:56']]
    }[t];
    setTimeout(function () { pairInto(t, $('#a-qr'), $('#a-url')); }, 0);
    return '<div class="p-body top" style="gap:18px"><h2>Add playlist</h2>' +
      '<div class="types">' + [['m3u', 'M3U link', 'Link to a list'], ['xtream', 'Xtream Codes', 'Server + login'], ['stalker', 'Portal', 'Portal + MAC']].map(function (x) { return '<div class="type f ' + (t === x[0] ? 'on' : '') + '" data-f data-act="addtype" data-v="' + x[0] + '" data-key="type-' + x[0] + '">' + x[1] + '<small>' + x[2] + '</small></div>'; }).join('') + '</div>' +
      '<div class="qr-box"><div class="qr" id="a-qr"></div><div><h4>Scan with your phone</h4><p>Fill it in on the phone, it appears here by itself. Phone and TV on the same Wi-Fi.</p><div class="url" id="a-url"></div></div></div>' +
      '<div class="or">or type it with the remote</div>' +
      '<div class="p-scroll" style="flex:1"><div class="p-scroll-in">' + fields.map(function (f) { return '<div><span class="lbl" style="margin-top:4px">' + f[1] + '</span><div class="field f" data-f data-act="field" data-key="f-' + f[0] + '"><input id="a-' + f[0] + '" placeholder="' + esc(f[2]) + '"' + (f[0] === 'pass' ? ' type="password"' : '') + ' autocomplete="off" spellcheck="false"></div></div>'; }).join('') +
      '<div class="help" id="a-msg" style="color:var(--bad);min-height:24px">' + esc(A.addMsg) + '</div>' +
      '<div class="btns"><div class="btn pri f" data-f data-act="save" data-key="save">' + ic('plus') + ' Add & load</div></div></div></div></div>';
  }
};
function epTitle(t, n) {
  t = String(t || '').replace(/^.*?\bS\d{1,2}\s*E\d{1,3}\b\s*[-–:|]*\s*/i, '').trim();
  return t || 'Episode ' + n;
}
function epId(s, e) { return e.src.xe || (s.k + ':' + e.s + ':' + e.e); }
function saveManual() {
  var v = function (id) { var el = $('#a-' + id); return el ? el.value.trim() : ''; };
  var t = A.addType, d = { type: t, name: v('name') }, err = '';
  if (t === 'm3u') { d.url = v('url'); d.epg = v('epg'); if (!/^https?:\/\/\S+$/i.test(d.url)) err = 'The link must start with http:// or https://'; }
  if (t === 'xtream') { d.server = v('server').replace(/\/+$/, ''); if (d.server && !/^https?:\/\//i.test(d.server)) d.server = 'http://' + d.server; d.user = v('user'); d.pass = v('pass'); if (!/^https?:\/\/\S+$/i.test(d.server)) err = 'Server address looks wrong.'; else if (!d.user || !d.pass) err = 'Username and password are both needed.'; }
  if (t === 'stalker') { d.portal = v('portal'); if (d.portal && !/^https?:\/\//i.test(d.portal)) d.portal = 'http://' + d.portal; d.mac = v('mac').toUpperCase(); if (!/^https?:\/\/\S+$/i.test(d.portal)) err = 'Portal address looks wrong.'; else if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(d.mac)) err = 'MAC must look like 00:1A:79:12:34:56.'; }
  if (err) { $('#a-msg').textContent = err; return; }
  if (!d.name) d.name = t === 'm3u' ? 'My playlist' : t === 'xtream' ? 'My IPTV' : 'My portal';
  addPlaylist(d, false);
}

/* ---------- actions ---------- */
function act(el) {
  var d = el.dataset, a = d.act;
  if (d.go) { closePanel(true); return show(d.go); }
  switch (a) {
    case 'close': return closePanel();
    case 'switch': return nextPlaylist();
    case 'lv-list': case 'lv-guide': A.liveView = a === 'lv-list' ? 'list' : 'guide'; if (a === 'lv-guide') Player.stop(); return show('live');
    case 'guide': A.liveView = 'guide'; return show('live');
    case 'reload': return A.pl && fetchData(A.pl, true);
    case 'ch': return openPanel('ch', d.k);
    case 'mv': return openPanel('mv', d.k);
    case 'sh': return openPanel('sh', d.k);
    case 'cont': var it = A.byKey[d.k]; if (it) openPanel(it.k.charAt(0) === 's' ? 'sh' : 'mv', it.k); return;
    case 'watch': var c = A.byKey[d.k]; if (c) { closePanel(true); Player.play(c, { full: true }); } return;
    case 'play': var m = A.byKey[d.k]; if (m) { closePanel(true); Player.play(m, { full: true, from: +d.from || 0 }); } return;
    case 'ep':
      var s = A.byKey[A.panel.key], eps = s.eps || s._eps || [], e = eps[+d.i]; if (!e) return;
      var r = resumeOf('e:' + epId(s, e)), from = r && r.d && r.t < r.d * 0.95 ? r.t : 0;
      closePanel(true);
      return Player.play({ k: 'e:' + epId(s, e), n: s.n, ep: e, show: s, src: e.src, poster: s.poster }, { full: true, from: from, eps: eps, epIdx: +d.i });
    case 'season': return openPanel('sh', A.panel.key, { season: +d.s, focusKey: 'season-' + d.s });
    case 'fav': toggleFav(d.k); return openPanel(A.panel.kind, A.panel.key, { focusKey: 'fav', season: A.panel.season });
    case 'favtab': A.favTab = d.tab; return show('favs');
    case 'sort': A.vod[d.kind].sort = d.sort; A.memo = {}; show(d.kind, { focus: false }); UI.focus(d.kind + '-sort', { el: $('#vd-sort-' + d.kind + ' [data-sort="' + d.sort + '"]') }); return;
    case 'typeq': var q = $('#q'); if (q) q.focus(); return;
    case 'field': var inp = el.querySelector('input'); if (inp) inp.focus(); return;
    case 'add': A.addMsg = ''; return openPanel('add', '');
    case 'addtype': A.addType = d.v; return openPanel('add', '', { focusKey: 'type-' + d.v });
    case 'save': return saveManual();
    case 'pl': return openPanel('pl', d.id);
    case 'use': var p = A.pls.filter(function (x) { return x.id === d.id; })[0]; closePanel(true); if (p) usePlaylist(p); return;
    case 'update': var p2 = A.pls.filter(function (x) { return x.id === d.id; })[0]; closePanel(true); if (p2) { if (A.pl && A.pl.id === p2.id) { fetchData(p2, false); show('settings'); } else usePlaylist(p2, true); } return;
    case 'remove':
      if (!el.classList.contains('armed')) { el.classList.add('armed'); el.innerHTML = ic('trash') + ' Press OK again to remove'; return; }
      A.pls = A.pls.filter(function (x) { return x.id !== d.id; }); savePls(); Store.del('data:' + d.id); delete Prefs.d.favs[d.id]; Prefs.save();
      closePanel(true); toast('Playlist removed');
      if (A.pl && A.pl.id === d.id) { A.pl = null; A.data = null; if (A.pls.length) usePlaylist(A.pls[0]); else show('welcome'); } else show('settings');
      return;
    case 'epg-now': if (A.pl) { delete A.pl.epgAt; A.epg = {}; loadEpg(); toast('Updating the TV guide…'); } return;
    case 'tg': Prefs.d[d.pref] = !Prefs.d[d.pref]; Prefs.save(); A.memo = {}; if (d.pref === 'preview' && !Prefs.d.preview) Player.stop(); return show('settings', { focus: false }), UI.focus('settings', { el: $('[data-key="' + d.pref + '"]') });
    case 'fmt': Prefs.d.liveFmt = Prefs.d.liveFmt === 'ts' ? 'm3u8' : 'ts'; Prefs.save(); show('settings', { focus: false }); UI.focus('settings', { el: $('[data-key="fmt"]') }); return;
    case 'theme': Prefs.d.theme = d.v; Prefs.save(); applyTheme(); show('settings', { focus: false }); UI.focus('settings', { el: $('[data-key="th-' + d.v + '"]') }); return;
    case 'wall': Prefs.d.wall = d.v; Prefs.save(); applyTheme(); show('settings', { focus: false }); UI.focus('settings', { el: $('[data-key="w-' + d.v + '"]') }); return;
  }
}
function nextPlaylist() {
  if (A.pls.length < 2) { toast(A.pls.length ? 'Only one playlist. Add more in Playlists & settings.' : 'No playlists yet'); return; }
  var i = A.pls.indexOf(A.pl); var p = A.pls[(i + 1) % A.pls.length]; toast('Switched to “' + p.name + '”'); usePlaylist(p);
}

/* ---------- player ---------- */
var video = $('#video');
var Player = {
  mode: 'off', item: null, list: null,
  play: function (item, o) {
    o = o || {};
    var self = this, pl = A.pl, live = item.k.charAt(0) === 'l';
    if (this.item && this.item.k === item.k && this.mode !== 'off') { if (o.full) this.full(); return; }
    this.save(); this.item = item; this.o = o; this.live = live; this.fmt = Prefs.d.liveFmt; this.tried = false;
    if (live) addRecent(item.k);
    if (o.full) this.full(); else { this.mode = 'mini'; video.style.display = ''; this.place(); }
    this.msg('<span class="spin"></span>');
    Sources.url(pl, item.src, this.fmt).then(function (u) {
      if (self.item !== item) return;
      video.src = u; video.load();
      if (o.from) video.addEventListener('loadedmetadata', function f() { video.removeEventListener('loadedmetadata', f); try { video.currentTime = o.from; } catch (e) {} });
      var p = video.play(); if (p && p.catch) p.catch(function () {});
    }).catch(function (e) { self.msg('Could not start: ' + esc(e.message || e)); });
  },
  place: function () {
    var box = $('#lv-prev');
    if (!box || A.screen !== 'live') { video.style.display = 'none'; $('#miniov').style.display = 'none'; return; }
    var r = box.getBoundingClientRect(), s = stage.getBoundingClientRect(), k = A.scale || 1;
    var pos = 'left:' + ((r.left - s.left) / k) + 'px;top:' + ((r.top - s.top) / k) + 'px;width:' + (r.width / k) + 'px;height:' + (r.height / k) + 'px;';
    video.style.cssText = 'display:block;position:absolute;z-index:5;border-radius:22px;' + pos + 'object-fit:cover;pointer-events:none';
    var ov = $('#miniov'), it = this.item;
    ov.style.cssText = 'display:block;' + pos;
    if (it && ov.getAttribute('data-k') !== it.k) {
      ov.setAttribute('data-k', it.k);
      ov.innerHTML = '<span class="tag live live-b">LIVE</span><div class="msg" id="mini-msg"></div><div class="ov">' + logoHtml(it.n, it.logo) + '<span class="n">' + esc(it.n) + '</span><span style="margin-left:auto;font-weight:500;font-size:18px;opacity:.85;white-space:nowrap">OK = full screen</span></div>';
    }
  },
  full: function () {
    this.mode = 'full'; $('#miniov').style.display = 'none';
    video.style.cssText = 'display:block;position:absolute;z-index:39;left:0;top:0;width:1920px;height:1080px;object-fit:contain;background:#000';
    $('#player').classList.add('on'); this.osd(); this.wake();
  },
  back: function () {
    if (this.live && A.screen === 'live' && A.liveView === 'list' && Prefs.d.preview) {
      $('#player').classList.remove('on'); this.mode = 'mini'; this.place();
      var z = UI.zones['lv-chans']; if (z) { var i = SCREENS.live.items().indexOf(this.item); if (i >= 0) { z.idx = i; } UI.focus('lv-chans'); SCREENS.live.side(); this.place(); }
    } else { this.stop(); UI.focus(A.back && UI.zones[A.back] ? A.back : A.entry) || UI.focus('nav'); }
  },
  stop: function () {
    this.save(); clearTimeout(SCREENS.live.pt);
    this.mode = 'off'; this.item = null;
    video.pause(); video.removeAttribute('src'); try { video.load(); } catch (e) {}
    video.style.display = 'none'; $('#miniov').style.display = 'none'; $('#miniov').removeAttribute('data-k'); $('#player').classList.remove('on'); $('#player').innerHTML = '';
  },
  save: function () {
    var it = this.item; if (!it || this.live || !video.duration || !isFinite(video.duration)) return;
    Prefs.d.resume[resumeKey(it.k)] = { k: it.k, sk: it.show ? it.show.k : '', n: it.n, label: it.ep ? 'S' + it.ep.s + ' · E' + it.ep.e : '', t: Math.floor(video.currentTime), d: Math.floor(video.duration), at: Date.now(), img: it.poster || '' };
    Prefs.save();
  },
  msg: function (h) {
    this.msgOn = !!h;
    if (this.mode === 'full') { var m = $('#p-msg'); if (m) m.innerHTML = h || ''; }
    else { var lm = $('#mini-msg'); if (lm) lm.innerHTML = h || ''; }
  },
  osd: function () {
    var it = this.item; if (!it) return;
    var nn = this.live ? nowNext(it) : {};
    $('#player').innerHTML = '<div class="osd-top"><span>' + (this.live ? '<span class="tag live" style="font-size:18px">LIVE</span>' : '') + '</span><span id="p-clock">' + hm(Date.now()) + '</span></div><div class="p-msg" id="p-msg"></div>' +
      '<div class="osd">' + logoHtml(it.n, it.logo || it.poster) + '<div class="mid"><h2>' + esc(this.live ? (nn.now ? nn.now[2] : it.n) : it.ep ? it.n + ' · S' + it.ep.s + ' E' + it.ep.e : it.n) + '</h2><p>' + esc(this.live ? it.n + (nn.next ? ' · next ' + hm(nn.next[0]) + ' ' + nn.next[2] : '') : it.ep ? it.ep.n : (it.g || '')) + '</p><div class="bar"><i id="p-bar" style="width:' + (this.live ? pct(nn.now) : 0) + '%"></i></div>' + (this.live ? '' : '<div class="times"><span id="p-t">0:00</span><span id="p-d"></span></div>') + '</div>' +
      '<div class="side">' + (this.live ? '▲▼ change channel<br>BACK ' + (A.screen === 'live' && Prefs.d.preview ? 'to the list' : 'to close') : '◀▶ 10 s · OK pause<br>BACK to close') + '</div></div>';
    if (this.msgOn) this.msg('<span class="spin"></span>');
  },
  wake: function () { var p = $('#player'); p.classList.remove('idle'); clearTimeout(this.it); this.it = setTimeout(function () { if (!video.paused) p.classList.add('idle'); }, 4000); },
  zap: function (d) {
    var list = A.screen === 'live' ? SCREENS.live.items() : A.data.live, i = list.indexOf(this.item);
    if (i < 0) list = A.data.live, i = list.indexOf(this.item);
    var n = list[(i + d + list.length) % list.length]; if (!n) return;
    this.play(n, { full: true });
    var z = UI.zones['lv-chans']; if (z && A.screen === 'live') { var j = SCREENS.live.items().indexOf(n); if (j >= 0) { z.idx = j; z.draw(); SCREENS.live.side(); } }
  },
  key: function (k) {
    this.wake();
    if (k === 'back') return this.back();
    if (this.live) {
      if (k === 'up' || k === 'pgup') return this.zap(-1);
      if (k === 'down' || k === 'pgdn') return this.zap(1);
      if (k === 'red') { toggleFav(this.item.k); return; }
      return;
    }
    if (k === 'left' || k === 'right' || k === 'rew' || k === 'ff') { try { video.currentTime = Math.max(0, video.currentTime + (k === 'left' || k === 'rew' ? -10 : 10) * (k === 'rew' || k === 'ff' ? 3 : 1)); } catch (e) {} return; }
    if (k === 'enter' || k === 'playpause') { if (video.paused) video.play(); else { video.pause(); this.save(); } return; }
    if (k === 'play') return video.play();
    if (k === 'pause') { video.pause(); this.save(); return; }
    if (k === 'stop') return this.back();
  }
};
video.addEventListener('playing', function () { Player.msg(''); });
video.addEventListener('waiting', function () { Player.msg('<span class="spin"></span>'); });
video.addEventListener('error', function () {
  // Some players (HLS) fire 'error' with no MediaError while playing fine: ignore those.
  if (!Player.item || !video.error) return;
  if (Player.live && Player.item.src.xl && !Player.tried) {
    Player.tried = true; Player.fmt = Player.fmt === 'ts' ? 'm3u8' : 'ts';
    Sources.url(A.pl, Player.item.src, Player.fmt).then(function (u) { video.src = u; video.play(); });
    return;
  }
  Player.msg(ic('x', 'style="width:60px;height:60px"') + '<span>This stream would not play</span><small>The channel may be offline, or the provider allows fewer screens.</small>');
});
var saveTick = 0;
video.addEventListener('timeupdate', function () {
  if (Player.mode !== 'full' || Player.live) return;
  var b = $('#p-bar'), t = $('#p-t'), d = $('#p-d');
  if (b && video.duration) b.style.width = (video.currentTime / video.duration * 100) + '%';
  if (t) t.textContent = dur(video.currentTime); if (d && video.duration) d.textContent = dur(video.duration);
  if (++saveTick % 40 === 0) Player.save();
});
video.addEventListener('ended', function () {
  if (Player.live) return;
  var o = Player.o || {};
  Player.save();
  if (o.eps && o.epIdx + 1 < o.eps.length) { var s = Player.item.show, e = o.eps[o.epIdx + 1]; Player.play({ k: 'e:' + epId(s, e), n: s.n, ep: e, show: s, src: e.src, poster: s.poster }, { full: true, eps: o.eps, epIdx: o.epIdx + 1 }); }
  else Player.back();
});
$('#player').addEventListener('click', function () { if (Player.mode === 'full') Player.key(Player.live ? 'back' : 'enter'); });
$('#player').addEventListener('mousemove', function () { Player.wake(); });
document.addEventListener('visibilitychange', function () { if (document.hidden) Player.stop(); });
window.addEventListener('webOSRelaunch', function () { /* app brought back to front */ });

/* ---------- keys ---------- */
var KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'enter', 461: 'back', 27: 'back', 8: 'back', 33: 'pgup', 34: 'pgdn', 403: 'red', 404: 'green', 405: 'yellow', 406: 'blue', 415: 'play', 19: 'pause', 413: 'stop', 417: 'ff', 412: 'rew', 179: 'playpause' };
var LETTERS = { r: 'red', g: 'green', y: 'yellow', b: 'blue', f: 'red' };
var lastBack = 0;
document.addEventListener('keydown', function (e) {
  var inInput = document.activeElement && document.activeElement.tagName === 'INPUT';
  var k = KEYS[e.keyCode];
  if (inInput) {
    // Typing: only Enter / Back / up / down leave the box (Backspace keeps deleting letters).
    if (e.keyCode === 13 || e.keyCode === 461 || e.keyCode === 27 || k === 'up' || k === 'down') {
      document.activeElement.blur(); e.preventDefault();
      if (k === 'up' || k === 'down') UI.key(k);
    }
    return;
  }
  if (!k && !e.ctrlKey && !e.metaKey) k = LETTERS[e.key];
  if (!k) return;
  e.preventDefault();
  A.navFallback = false;
  if (Player.mode === 'full') return Player.key(k);
  if (k === 'back') {
    if (document.body.classList.contains('panel-open')) return closePanel();
    if (UI.cur && UI.cur.name === 'nav' && A.screen !== 'home' && A.screen !== 'welcome') return show('home');
    if (A.screen !== 'home' && A.screen !== 'welcome') return show('home');
    if (Date.now() - lastBack < 2500) { if (window.PalmSystem && PalmSystem.platformBack) PalmSystem.platformBack(); else window.close(); return; }
    lastBack = Date.now(); toast('Press Back again to leave Reel TV'); return;
  }
  if (k === 'red') { var it = UI.item(); if (it && it.fav) toggleFav(it.fav); return; }
  if (k === 'green') { closePanel(true); return show('search'); }
  if (k === 'yellow') { closePanel(true); A.liveView = A.screen === 'live' && A.liveView === 'guide' ? 'list' : 'guide'; return show('live'); }
  if (k === 'blue') return nextPlaylist();
  if (k === 'play' || k === 'playpause') { if (A.screen === 'live' && UI.cur && (UI.cur.name === 'lv-chans' || UI.cur.name === 'lv-guide')) { var c = UI.cur.item(); if (c) Player.play(A.byKey[c.fav], { full: true }); } return; }
  if (k === 'enter') return UI.enter();
  if (k === 'left' || k === 'right' || k === 'up' || k === 'down' || k === 'pgup' || k === 'pgdn') return UI.key(k);
});
// webOS Magic Remote: hide focus ring look-alike issues when pointer shows/hides (cursorStateChange)
document.addEventListener('cursorStateChange', function () {});

/* ---------- start ---------- */
function start() {
  Prefs.load(); applyTheme(); fit();
  setInterval(function () { var c = $('.clock'); if (c) { var d = new Date(); c.textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + hm(d); } if (A.screen === 'live' || A.screen === 'home') refreshScreen(true); }, 30000);
  Promise.all([Store.init().then(function () { return Store.get('playlists'); }), Bridge.init()]).then(function (r) {
    A.pls = r[0] || [];
    if (Bridge.ok) Bridge.get('/api/events?nowait=1').then(function (x) { A.lastEv = x.last || 0; listenPhone(); }).catch(function () {});
    if (!A.pls.length) return show('welcome');
    var pl = A.pls.filter(function (p) { return p.id === Prefs.d.active; })[0] || A.pls[0];
    usePlaylist(pl);
    if (Prefs.d.lastCh && Prefs.d.lastChKey) {
      var wait = setInterval(function () { if (A.data) { clearInterval(wait); var c = A.byKey[Prefs.d.lastChKey]; if (c) { A.liveView = 'list'; show('live'); Player.play(c, { full: true }); } } }, 300);
      setTimeout(function () { clearInterval(wait); }, 20000);
    }
  });
}
start();
