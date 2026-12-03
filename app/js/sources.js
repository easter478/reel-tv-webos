/* Playlist readers: M3U, Xtream Codes, Stalker portal. All produce the same shape:
 *   { live:[ch], movies:[vod], series:[show], groups:{live:[],movies:[],series:[]}, epgUrl, info, at }
 *   ch   = { k, n, g, logo, epg, num, src }
 *   vod  = { k, n, g, poster, year, rating, src, plot }
 *   show = { k, n, g, poster, year, rating, src, eps:[{s, e, n, src}] (M3U only) }
 * src is how to play it; logins are only ever in the (encrypted) playlist record, never in prefs. */
'use strict';

var REGION_NAMES = {
  UK: 'United Kingdom', GB: 'United Kingdom', US: 'USA', USA: 'USA', IN: 'India', IND: 'India', CA: 'Canada', CAN: 'Canada', AU: 'Australia', AUS: 'Australia',
  NZ: 'New Zealand', IE: 'Ireland', IRE: 'Ireland', DE: 'Germany', GER: 'Germany', FR: 'France', FRA: 'France', ES: 'Spain', ESP: 'Spain', IT: 'Italy', ITA: 'Italy',
  NL: 'Netherlands', BE: 'Belgium', PT: 'Portugal', POR: 'Portugal', BR: 'Brazil', BRA: 'Brazil', AR: 'Arabic', ARG: 'Argentina', MX: 'Mexico', MEX: 'Mexico', LAT: 'Latino',
  TR: 'Turkey', TUR: 'Turkey', PL: 'Poland', POL: 'Poland', RO: 'Romania', GR: 'Greece', AL: 'Albania', ALB: 'Albania', RU: 'Russia', RUS: 'Russia', UA: 'Ukraine',
  SE: 'Sweden', SWE: 'Sweden', NO: 'Norway', DK: 'Denmark', FI: 'Finland', CH: 'Switzerland', AT: 'Austria', HU: 'Hungary', CZ: 'Czechia', SK: 'Slovakia',
  EXYU: 'Ex-Yu', YU: 'Ex-Yu', HR: 'Croatia', RS: 'Serbia', BG: 'Bulgaria', AR_: 'Arabic', ARAB: 'Arabic', AE: 'UAE', SA: 'Saudi Arabia', EG: 'Egypt', MA: 'Morocco',
  PK: 'Pakistan', PAK: 'Pakistan', BD: 'Bangladesh', LK: 'Sri Lanka', NP: 'Nepal', PH: 'Philippines', TH: 'Thailand', VN: 'Vietnam', ID: 'Indonesia', MY: 'Malaysia',
  CN: 'China', JP: 'Japan', KR: 'Korea', AF: 'Africa', NG: 'Nigeria', ZA: 'South Africa', KE: 'Kenya', CAR: 'Caribbean', IR: 'Iran', IL: 'Israel', KU: 'Kurdish',
  EN: 'English', ENG: 'English', HINDI: 'India', TAMIL: 'India', TELUGU: 'India', MALAYALAM: 'India', PUNJABI: 'India', SPORTS: '', VIP: '', '4K': '', UHD: '', FHD: '', HD: ''
};
var WORD_REGIONS = { 'UNITED KINGDOM': 'UK', 'INDIA': 'IN', 'INDIAN': 'IN', 'CANADA': 'CA', 'AUSTRALIA': 'AU', 'GERMANY': 'DE', 'FRANCE': 'FR', 'SPAIN': 'ES', 'ITALY': 'IT', 'ARABIC': 'ARAB', 'TURKEY': 'TR', 'PORTUGAL': 'PT', 'BRAZIL': 'BR', 'PAKISTAN': 'PK', 'IRELAND': 'IE', 'POLAND': 'PL', 'AFRICA': 'AF', 'LATINO': 'LAT', 'USA': 'US' };

/* Region code from a group or channel name: "UK | Sports", "[DE] News", "US: Movies", "VOD | IN - Hindi", "INDIA HINDI". */
function regionOf(s) {
  if (!s) return '';
  var t = String(s).toUpperCase().replace(/^\s*(VOD|SERIES|MOVIES?|LIVE|TV)\s*[|:\-–]\s*/, '');
  var m = /^\s*[\[(|]?\s*([A-Z]{2,5}|4K)\s*[\])|]?\s*[|:\-–•]/.exec(t) || /^\s*[\[(]([A-Z]{2,5})[\])]/.exec(t) || /^\s*\|([A-Z]{2,5})\|/.exec(t);
  if (m && REGION_NAMES[m[1]] !== undefined) { var name = REGION_NAMES[m[1]]; if (!name) return ''; return codeFor(name, m[1]); }
  for (var w in WORD_REGIONS) if (t.indexOf(w) === 0) return WORD_REGIONS[w];
  return '';
}
function codeFor(name, code) { if (name === 'United Kingdom') return 'UK'; if (name === 'USA') return 'US'; if (name === 'India') return 'IN'; if (name === 'Arabic') return 'ARAB'; if (name === 'Ex-Yu') return 'EXYU'; return code.length > 3 ? code.slice(0, 4) : code; }
function regionName(code) { return REGION_NAMES[code] || code; }

/* ---------- M3U ---------- */
var SE_RE = /^(.*?)[\s._\-]*\bS(\d{1,2})\s*[._\- ]?\s*E(\d{1,3})\b/i;
function parseM3U(text, base) {
  var lines = text.split(/\r?\n/), out = { live: [], movies: [], series: [], epgUrl: '' }, cur = null, opts = {}, extgrp = '';
  var showMap = {};
  var head = /^#EXTM3U(.*)$/m.exec(text.slice(0, 4000));
  if (head) { var g = /(?:url-tvg|x-tvg-url|tvg-url)="([^"]+)"/i.exec(head[1]); if (g) out.epgUrl = g[1].split(',')[0].trim(); }
  for (var i = 0; i < lines.length; i++) {
    var L = lines[i].trim();
    if (!L) continue;
    if (L.charAt(0) === '#') {
      if (L.indexOf('#EXTINF') === 0) {
        var comma = findTitleComma(L), attrs = L.slice(0, comma), title = L.slice(comma + 1).trim();
        cur = { n: title, a: {} };
        var re = /([\w-]+)="([^"]*)"/g, m;
        while ((m = re.exec(attrs))) cur.a[m[1].toLowerCase()] = m[2];
        var dm = /^#EXTINF:\s*(-?\d+)/.exec(attrs); cur.dur = dm ? +dm[1] : -1;
      } else if (L.indexOf('#EXTGRP:') === 0) extgrp = L.slice(8).trim();
      else if (L.indexOf('#EXTVLCOPT:') === 0) {
        var o = L.slice(11), eq = o.indexOf('=');
        if (eq > 0) opts[o.slice(0, eq).toLowerCase()] = o.slice(eq + 1);
      }
      continue;
    }
    // URL line
    var url = L, ua = opts['http-user-agent'] || '', ref = opts['http-referrer'] || opts['http-referer'] || '';
    var pipe = url.indexOf('|');
    if (pipe > 0) {
      url.slice(pipe + 1).split('&').forEach(function (kv) { var p = kv.split('='); if (/user-agent/i.test(p[0])) ua = decodeURIComponent(p[1] || ''); if (/referr?er/i.test(p[0])) ref = decodeURIComponent(p[1] || ''); });
      url = url.slice(0, pipe);
    }
    if (!/^[a-z]+:\/\//i.test(url) && base) { try { url = new URL(url, base).href; } catch (e) {} }
    var it = cur || { n: url.split('/').pop(), a: {}, dur: -1 };
    var group = it.a['group-title'] || extgrp || it.a['tvg-group'] || '';
    var name = it.n || it.a['tvg-name'] || 'Untitled';
    var src = { u: url }; if (ua) src.ua = ua; if (ref) src.ref = ref;
    var kind = classify(url, group, name, it.dur);
    if (!group) group = regionOf(name) ? regionName(regionOf(name)) : 'Ungrouped';
    if (kind === 'live') {
      out.live.push({ k: 'l:' + (it.a['tvg-id'] || '') + ':' + name, n: name, g: group, logo: it.a['tvg-logo'] || it.a.logo || '', epg: it.a['tvg-id'] || '', num: +it.a['tvg-chno'] || 0, src: src });
    } else if (kind === 'series') {
      var se = SE_RE.exec(name), show = se ? se[1].replace(/[\s\-_.:|]+$/, '').trim() : name, key = group + '|' + show.toLowerCase();
      var s = showMap[key];
      if (!s) { s = showMap[key] = { k: 's:' + show, n: show, g: group, poster: it.a['tvg-logo'] || '', year: yearOf(name), eps: [] }; out.series.push(s); }
      s.eps.push({ s: se ? +se[2] : 1, e: se ? +se[3] : s.eps.length + 1, n: name, src: src });
    } else {
      out.movies.push({ k: 'm:' + name, n: cleanTitle(name), g: group, poster: it.a['tvg-logo'] || '', year: yearOf(name), q: qualityOf(name + ' ' + group), src: src });
    }
    cur = null; opts = {}; extgrp = '';
  }
  out.series.forEach(function (s) { s.eps.sort(function (a, b) { return a.s - b.s || a.e - b.e; }); });
  return out;
}
function findTitleComma(L) {
  // The title comma is the first comma that is not inside quotes.
  var q = false;
  for (var i = 0; i < L.length; i++) { var c = L.charAt(i); if (c === '"') q = !q; else if (c === ',' && !q) return i; }
  return L.length;
}
function classify(url, group, name, d) {
  var u = url.toLowerCase(), g = (group || '').toLowerCase();
  if (/\/series\//.test(u)) return 'series';
  if (/\/movies?\//.test(u)) return 'movie';
  if (/\/live\//.test(u)) return 'live';
  if (/\b(series|tv shows?|shows|seasons?|serien|séries|dizi)\b/.test(g)) return 'series';
  if (/\b(vod|movies?|films?|cinema|filmes|peliculas|películas|kino)\b/.test(g) && !/24\/7|24-7/.test(g)) return 'movie';
  if (SE_RE.test(name)) return 'series';
  if (/\.(mp4|mkv|avi|mov|m4v|wmv)(\?|$)/.test(u)) return 'movie';
  return 'live';
}
function yearOf(n) { var m = /\b(19[3-9]\d|20[0-4]\d)\b/.exec(n || ''); return m ? +m[1] : 0; }
function qualityOf(n) { n = (n || '').toUpperCase(); return /\b(4K|UHD|2160P)\b/.test(n) ? '4K' : /\b(FHD|1080P)\b/.test(n) ? 'FHD' : /\b(HD|720P)\b/.test(n) ? 'HD' : ''; }
function cleanTitle(n) { return String(n || '').replace(/^\s*[\[(|]?[A-Z]{2,4}[\])|]?\s*[|:\-–]\s*/, '').trim() || n; }

/* An M3U link that is really an Xtream account: http://host:port/get.php?username=U&password=P&... */
function xtreamFromM3U(u) {
  var m = /^(https?:\/\/[^/]+)\/get\.php\?(.*)$/i.exec(u || '');
  if (!m) return null;
  var q = {}; m[2].split('&').forEach(function (kv) { var p = kv.split('='); q[decodeURIComponent(p[0])] = decodeURIComponent((p[1] || '').replace(/\+/g, ' ')); });
  if (!q.username || !q.password) return null;
  return { server: m[1], user: q.username, pass: q.password };
}

/* ---------- Xtream ---------- */
var Xtream = {
  api: function (pl, action, extra) {
    var u = pl.server + '/player_api.php?username=' + encodeURIComponent(pl.user) + '&password=' + encodeURIComponent(pl.pass) + (action ? '&action=' + action : '') + (extra || '');
    return Bridge.json(u);
  },
  load: function (pl, progress) {
    var A = this.api.bind(this, pl), out = { live: [], movies: [], series: [], epgUrl: pl.server + '/xmltv.php?username=' + encodeURIComponent(pl.user) + '&password=' + encodeURIComponent(pl.pass) };
    progress('Signing in…');
    return A('').then(function (info) {
      if (!info || !info.user_info) throw new Error('No reply from the server. Check the address.');
      if (String(info.user_info.auth) === '0') throw new Error('Wrong username or password.');
      var ui = info.user_info;
      out.info = { status: ui.status, exp: ui.exp_date ? +ui.exp_date * 1000 : 0, max: +ui.max_connections || 0, active: +ui.active_cons || 0 };
      if (ui.status && !/active/i.test(ui.status)) throw new Error('Account status: ' + ui.status);
      progress('Loading live channels…');
      return Promise.all([A('get_live_categories'), A('get_live_streams')]);
    }).then(function (r) {
      var cats = catMap(r[0]);
      (r[1] || []).forEach(function (s) {
        out.live.push({ k: 'l:' + s.stream_id, n: s.name || '', g: cats[s.category_id] || 'Other', logo: s.stream_icon || '', epg: s.epg_channel_id || '', num: +s.num || 0, src: { xl: s.stream_id }, arch: +s.tv_archive || 0 });
      });
      progress('Loading movies…');
      return Promise.all([A('get_vod_categories'), A('get_vod_streams')]);
    }).then(function (r) {
      var cats = catMap(r[0]);
      (r[1] || []).forEach(function (s) {
        out.movies.push({ k: 'm:' + s.stream_id, n: s.name || '', g: cats[s.category_id] || 'Other', poster: s.stream_icon || '', year: yearOf(s.name) || +String(s.releaseDate || s.year || '').slice(0, 4) || 0, rating: parseFloat(s.rating) || 0, q: qualityOf(s.name), added: +s.added || 0, src: { xm: s.stream_id, ext: s.container_extension || 'mp4' } });
      });
      progress('Loading series…');
      return Promise.all([A('get_series_categories'), A('get_series')]);
    }).then(function (r) {
      var cats = catMap(r[0]);
      (r[1] || []).forEach(function (s) {
        out.series.push({ k: 's:' + s.series_id, n: s.name || '', g: cats[s.category_id] || 'Other', poster: s.cover || '', year: yearOf(s.name) || +String(s.releaseDate || s.year || '').slice(0, 4) || 0, rating: parseFloat(s.rating) || 0, added: +s.last_modified || 0, plot: s.plot || '', src: { xs: s.series_id } });
      });
      return out;
    });
  },
  vodInfo: function (pl, id) { return this.api(pl, 'get_vod_info', '&vod_id=' + id); },
  seriesInfo: function (pl, id) { return this.api(pl, 'get_series_info', '&series_id=' + id); },
  shortEpg: function (pl, id) {
    return this.api(pl, 'get_short_epg', '&stream_id=' + id + '&limit=4').then(function (r) {
      return ((r && r.epg_listings) || []).map(function (p) {
        return [(+p.start_timestamp || Date.parse(p.start)) * (p.start_timestamp ? 1000 : 1), (+p.stop_timestamp || Date.parse(p.end)) * (p.stop_timestamp ? 1000 : 1), b64(p.title), b64(p.description)];
      });
    });
  }
};
function catMap(list) { var m = {}; (list || []).forEach(function (c) { m[c.category_id] = c.category_name; }); return m; }
function b64(s) { try { return decodeURIComponent(escape(atob(s || ''))); } catch (e) { return s || ''; } }

/* ---------- Stalker / MAG portal (live TV) ---------- */
var Stalker = {
  tokens: {},
  base: function (pl) { var u = pl.portal.replace(/\/+$/, ''); u = u.replace(/\/c$/, '').replace(/\/stalker_portal$/, '/stalker_portal'); return u; },
  headers: function (pl, token) {
    var h = { 'User-Agent': 'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3', 'X-User-Agent': 'Model: MAG250; Link: WiFi', 'Cookie': 'mac=' + encodeURIComponent(pl.mac) + '; stb_lang=en; timezone=Europe/London', 'Referer': this.base(pl) + '/c/' };
    if (token) h.Authorization = 'Bearer ' + token;
    return h;
  },
  call: function (pl, query, retry) {
    var self = this, b = this.base(pl), paths = pl._api ? [pl._api] : ['/server/load.php', '/portal.php', '/stalker_portal/server/load.php'];
    function attempt(i) {
      var url = b + paths[i] + '?' + query + '&JsHttpRequest=1-xml';
      return Bridge.json(url, self.headers(pl, self.tokens[pl.id])).then(function (r) { pl._api = paths[i]; return r && r.js; }, function (e) { if (i + 1 < paths.length) return attempt(i + 1); throw e; });
    }
    return attempt(0).then(function (js) {
      if ((js === undefined || js === null || js === false) && !retry) return self.handshake(pl).then(function () { return self.call(pl, query, true); });
      return js;
    });
  },
  handshake: function (pl) {
    var self = this; self.tokens[pl.id] = '';
    return this.call(pl, 'type=stb&action=handshake&token=', true).then(function (js) {
      if (!js || !js.token) throw new Error('The portal did not accept this MAC address.');
      self.tokens[pl.id] = js.token;
      return self.call(pl, 'type=stb&action=get_profile', true);
    });
  },
  load: function (pl, progress) {
    var self = this, out = { live: [], movies: [], series: [], epgUrl: '' };
    progress('Connecting to the portal…');
    return self.handshake(pl).then(function () { return self.call(pl, 'type=itv&action=get_genres'); }).then(function (genres) {
      var g = {}; (genres || []).forEach(function (x) { g[x.id] = x.title; });
      progress('Loading channels…');
      return self.call(pl, 'type=itv&action=get_all_channels').then(function (js) {
        var data = (js && js.data) || js || [];
        data.forEach(function (c) { out.live.push({ k: 'l:' + c.id, n: c.name, g: g[c.tv_genre_id] || 'Other', logo: c.logo && /^https?:/.test(c.logo) ? c.logo : '', epg: c.xmltv_id || '', num: +c.number || 0, src: { st: c.cmd } }); });
        return out;
      });
    });
  },
  link: function (pl, cmd) {
    return this.call(pl, 'type=itv&action=create_link&cmd=' + encodeURIComponent(cmd) + '&forced_storage=undefined&disable_ad=0').then(function (js) {
      var c = (js && js.cmd) || cmd; return String(c).replace(/^(ffmpeg|ffrt\d*|auto)\s+/i, '');
    });
  }
};

/* ---------- One entry point ---------- */
var Sources = {
  load: function (pl, progress) {
    progress = progress || function () {};
    var p;
    if (pl.type === 'xtream') p = Xtream.load(pl, progress);
    else if (pl.type === 'stalker') p = Stalker.load(pl, progress);
    else {
      progress('Downloading playlist…');
      p = Bridge.text(pl.url).then(function (t) {
        if (!/#EXTM3U|#EXTINF/.test(t.slice(0, 5000))) throw new Error('That link did not give an M3U playlist.');
        progress('Reading ' + Math.round(t.length / 1048576 * 10) / 10 + ' MB…');
        var out = parseM3U(t, pl.url);
        if (pl.epg) out.epgUrl = pl.epg;
        return out;
      });
    }
    return p.then(function (out) {
      if (pl.type === 'xtream' && pl.epg) out.epgUrl = pl.epg;
      out.groups = { live: groupList(out.live), movies: groupList(out.movies), series: groupList(out.series) };
      out.at = Date.now();
      return out;
    });
  },
  // Returns a playable URL (Promise) for an item.
  url: function (pl, src, fmt) {
    if (src.u) return Promise.resolve(src.u);
    if (src.xl) return Promise.resolve(pl.server + '/live/' + encodeURIComponent(pl.user) + '/' + encodeURIComponent(pl.pass) + '/' + src.xl + '.' + (fmt || 'm3u8'));
    if (src.xm) return Promise.resolve(pl.server + '/movie/' + encodeURIComponent(pl.user) + '/' + encodeURIComponent(pl.pass) + '/' + src.xm + '.' + (src.ext || 'mp4'));
    if (src.xe) return Promise.resolve(pl.server + '/series/' + encodeURIComponent(pl.user) + '/' + encodeURIComponent(pl.pass) + '/' + src.xe + '.' + (src.ext || 'mp4'));
    if (src.st) return Stalker.link(pl, src.st);
    return Promise.reject(new Error('Nothing to play'));
  }
};
function groupList(items) {
  var m = {}, order = [];
  items.forEach(function (it) { if (!(it.g in m)) { m[it.g] = 0; order.push(it.g); } m[it.g]++; });
  return order.map(function (g) { return { name: g, n: m[g], region: regionOf(g) }; });
}

if (typeof module !== 'undefined') module.exports = { parseM3U: parseM3U, regionOf: regionOf, xtreamFromM3U: xtreamFromM3U, classify: classify, groupList: groupList };
