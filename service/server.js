/* Reel TV helper server. Runs inside the TV (webOS JS service) or on a computer for testing.
 * Plain Node, no packages. Written for old Node too (webOS 22 ships Node 12+): no ?. or ??.
 *
 *  Phone (any device on the same Wi-Fi):
 *    GET  /add?t=CODE[&type=m3u|xtream|stalker]  phone page (CODE comes from the TV's QR)
 *    POST /api/submit?t=CODE                      playlist from the phone -> event for the app
 *  TV app only (127.0.0.1):
 *    GET  /api/info                               TV address + port
 *    POST /api/pair                               new QR code (CODE), valid 15 min
 *    GET  /api/events?since=N                     long poll for phone submissions
 *    GET  /proxy?u=URL[&h=base64 JSON headers]    fetch a playlist / API / guide without CORS limits
 *    POST /api/epg  {url, ids[], from, to}        XMLTV guide, streamed, cut to the asked channels + window
 */
'use strict';
var http = require('http');
var https = require('https');
var zlib = require('zlib');
var os = require('os');
var urlMod = require('url');
var crypto = require('crypto');
var fs = require('fs');
var path = require('path');

var BASE_PORT = 8686;
var state = { port: 0, server: null, pairs: {}, events: [], nextId: 1, waiters: [], epgCache: {} };
var PHONE_PAGE = fs.readFileSync(path.join(__dirname, 'phone.html'), 'utf8');

function lanIPs() {
  var out = [], ifs = os.networkInterfaces();
  Object.keys(ifs).forEach(function (k) {
    (ifs[k] || []).forEach(function (a) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push(a.address);
    });
  });
  // Prefer home-network ranges
  out.sort(function (a, b) { return rank(a) - rank(b); });
  function rank(ip) { return /^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3; }
  return out;
}
function isLocal(req) {
  var a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}
function send(res, code, body, type, extra) {
  var h = { 'Content-Type': type || 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
  res.writeHead(code, h);
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, max, cb) {
  var chunks = [], size = 0, done = false;
  req.on('data', function (c) { size += c.length; if (size > max) { done = true; cb(new Error('too big')); req.destroy(); } else chunks.push(c); });
  req.on('end', function () { if (!done) { done = true; cb(null, Buffer.concat(chunks).toString('utf8')); } });
  req.on('error', function (e) { if (!done) { done = true; cb(e); } });
}
function newCode() {
  var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.randomBytes(8), s = '';
  for (var i = 0; i < 8; i++) s += abc[b[i] % abc.length];
  return s;
}
function cleanPairs() {
  var now = Date.now();
  Object.keys(state.pairs).forEach(function (k) { if (state.pairs[k].exp < now) delete state.pairs[k]; });
}
function pushEvent(type, data) {
  var ev = { id: state.nextId++, type: type, data: data, at: Date.now() };
  state.events.push(ev);
  if (state.events.length > 20) state.events.shift();
  var w = state.waiters; state.waiters = [];
  w.forEach(function (f) { f(); });
}

/* ---------- validation of what the phone sends ---------- */
function str(v, max) { return typeof v === 'string' ? v.trim().slice(0, max || 2000) : ''; }
function isUrl(v) { return /^https?:\/\/[^\s]+$/i.test(v); }
function cleanPlaylist(p) {
  if (!p || typeof p !== 'object') return { error: 'Nothing was sent.' };
  var type = str(p.type, 10), name = str(p.name, 60);
  var out = { type: type, name: name };
  if (type === 'm3u') {
    out.url = str(p.url); out.epg = str(p.epg);
    if (!isUrl(out.url)) return { error: 'The playlist link must start with http:// or https://' };
    if (out.epg && !isUrl(out.epg)) return { error: 'The TV guide link must start with http:// or https://' };
  } else if (type === 'xtream') {
    out.server = str(p.server).replace(/\/+$/, ''); out.user = str(p.user, 200); out.pass = str(p.pass, 200);
    if (out.server && !/^https?:\/\//i.test(out.server)) out.server = 'http://' + out.server;
    if (!isUrl(out.server)) return { error: 'Server address looks wrong (example: http://line.provider.tv:8080).' };
    if (!out.user || !out.pass) return { error: 'Username and password are both needed.' };
  } else if (type === 'stalker') {
    out.portal = str(p.portal); out.mac = str(p.mac, 17).toUpperCase();
    if (out.portal && !/^https?:\/\//i.test(out.portal)) out.portal = 'http://' + out.portal;
    if (!isUrl(out.portal)) return { error: 'Portal address looks wrong (example: http://portal.provider.tv/c/).' };
    if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(out.mac)) return { error: 'MAC address must look like 00:1A:79:12:34:56.' };
  } else return { error: 'Pick a playlist type.' };
  if (!out.name) out.name = type === 'm3u' ? 'My playlist' : type === 'xtream' ? 'My IPTV' : 'My portal';
  return { playlist: out };
}

/* ---------- outgoing fetch (follows redirects, unzips) ---------- */
function fetchUrl(u, headers, cb, hops) {
  hops = hops || 0;
  var p; try { p = urlMod.parse(u); } catch (e) { return cb(e); }
  if (!/^https?:$/.test(p.protocol || '')) return cb(new Error('bad url'));
  var mod = p.protocol === 'https:' ? https : http;
  var h = { 'User-Agent': 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0 Safari/537.36 ReelTV/1.0', 'Accept-Encoding': 'gzip, deflate', 'Accept': '*/*' };
  if (headers) Object.keys(headers).forEach(function (k) { h[k] = headers[k]; });
  var req = mod.request({ protocol: p.protocol, hostname: p.hostname, port: p.port, path: p.path, method: 'GET', headers: h, rejectUnauthorized: false }, function (r) {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && hops < 6) {
      r.resume();
      return fetchUrl(urlMod.resolve(u, r.headers.location), headers, cb, hops + 1);
    }
    var stream = r, enc = (r.headers['content-encoding'] || '').toLowerCase();
    if (enc === 'gzip') stream = r.pipe(zlib.createGunzip());
    else if (enc === 'deflate') stream = r.pipe(zlib.createInflate());
    cb(null, r, stream, u);
  });
  req.setTimeout(30000, function () { req.abort(); });
  req.on('error', cb);
  req.end();
}
// A .gz guide that arrives without content-encoding: sniff the first bytes.
function maybeGunzip(stream, cb) {
  var first = true;
  var pass = new (require('stream').PassThrough)();
  stream.once('data', function (c) {
    if (first && c.length > 1 && c[0] === 0x1f && c[1] === 0x8b) {
      var gz = zlib.createGunzip(); gz.write(c); stream.pipe(gz); cb(gz);
    } else { pass.write(c); stream.pipe(pass); cb(pass); }
    first = false;
  });
  stream.once('end', function () { if (first) { pass.end(); cb(pass); } });
  stream.on('error', function (e) { pass.emit('error', e); });
}

function proxy(req, res, q) {
  var u = q.u, headers = null;
  if (!u) return send(res, 400, { error: 'no url' });
  if (q.h) { try { headers = JSON.parse(Buffer.from(q.h, 'base64').toString('utf8')); } catch (e) { headers = null; } }
  fetchUrl(u, headers, function (err, r, stream, finalUrl) {
    if (err) return send(res, 502, { error: String(err.message || err) });
    maybeGunzip(stream, function (s) {
      res.writeHead(r.statusCode, { 'Content-Type': r.headers['content-type'] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'X-Final-Url', 'X-Final-Url': finalUrl, 'Cache-Control': 'no-store' });
      s.pipe(res);
      s.on('error', function () { res.end(); });
    });
  });
}

/* ---------- XMLTV guide: streamed, only wanted channels and hours ---------- */
function xmltvTime(s) {
  // 20261203183000 +0100
  var m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/.exec(s || '');
  if (!m) return 0;
  var t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  if (m[7]) { var sign = m[7][0] === '-' ? -1 : 1; t -= sign * ((+m[7].substr(1, 2)) * 60 + (+m[7].substr(3, 2))) * 60000; }
  return t;
}
function unxml(s) {
  return (s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (a, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, '&').trim();
}
function loadEpg(url, cb) {
  var c = state.epgCache[url];
  if (c && Date.now() - c.at < 3 * 3600 * 1000) return cb(null, c.data);
  if (c && c.loading) return c.loading.push(cb);
  state.epgCache[url] = { loading: [cb], at: 0, data: null };
  var from = Date.now() - 3 * 3600 * 1000, to = Date.now() + 14 * 3600 * 1000;
  var progs = {}, names = {}, buf = '', count = 0;
  function finish(err) {
    var entry = state.epgCache[url], waiting = entry.loading || [];
    if (err && !count) { delete state.epgCache[url]; waiting.forEach(function (f) { f(err); }); return; }
    Object.keys(progs).forEach(function (k) { progs[k].sort(function (a, b) { return a[0] - b[0]; }); });
    var data = { progs: progs, names: names };
    state.epgCache[url] = { at: Date.now(), data: data };
    waiting.forEach(function (f) { f(null, data); });
  }
  fetchUrl(url, null, function (err, r, stream) {
    if (err) return finish(err);
    if (r.statusCode >= 400) { r.resume(); return finish(new Error('guide link answered ' + r.statusCode)); }
    maybeGunzip(stream, function (s) {
      s.setEncoding('utf8');
      s.on('data', function (chunk) {
        buf += chunk;
        var re = /<(programme|channel)\b([^>]*)>([\s\S]*?)<\/\1>/g, m, last = 0;
        while ((m = re.exec(buf))) {
          last = re.lastIndex;
          var attrs = m[2], body = m[3];
          if (m[1] === 'channel') {
            var cid = /id="([^"]*)"/.exec(attrs), dn = /<display-name[^>]*>([\s\S]*?)<\/display-name>/.exec(body);
            if (cid && dn) names[unxml(dn[1]).toLowerCase()] = unxml(cid[1]);
            continue;
          }
          var st = /start="([^"]*)"/.exec(attrs), sp = /stop="([^"]*)"/.exec(attrs), ch = /channel="([^"]*)"/.exec(attrs);
          if (!st || !ch) continue;
          var a = xmltvTime(st[1]), b = sp ? xmltvTime(sp[1]) : a + 3600000;
          if (b < from || a > to) continue;
          var t = /<title[^>]*>([\s\S]*?)<\/title>/.exec(body), d = /<desc[^>]*>([\s\S]*?)<\/desc>/.exec(body);
          var id = unxml(ch[1]);
          (progs[id] = progs[id] || []).push([a, b, unxml(t ? t[1] : ''), unxml(d ? d[1] : '').slice(0, 400)]);
          count++;
        }
        if (last) buf = buf.slice(last);
        if (buf.length > 4 * 1024 * 1024) buf = buf.slice(-1024 * 1024);
      });
      s.on('end', function () { finish(null); });
      s.on('error', function (e) { finish(e); });
    });
  });
}
function epg(req, res) {
  readBody(req, 8 * 1024 * 1024, function (err, body) {
    if (err) return send(res, 400, { error: 'bad body' });
    var q; try { q = JSON.parse(body); } catch (e) { return send(res, 400, { error: 'bad json' }); }
    loadEpg(q.url, function (e, data) {
      if (e) return send(res, 502, { error: String(e.message || e) });
      var out = {}, ids = q.ids || [], namesWanted = q.names || [];
      ids.forEach(function (id, i) {
        var key = id && data.progs[id] ? id : null;
        if (!key && namesWanted[i]) { var byName = data.names[String(namesWanted[i]).toLowerCase()]; if (byName && data.progs[byName]) key = byName; }
        if (key) out[i] = data.progs[key].slice(0, 12);
      });
      send(res, 200, { progs: out });
    });
  });
}

/* ---------- router ---------- */
function handle(req, res) {
  var p = urlMod.parse(req.url, true), q = p.query, route = p.pathname;
  if (req.method === 'OPTIONS') return send(res, 204, '', 'text/plain', { 'Access-Control-Allow-Methods': 'GET,POST', 'Access-Control-Allow-Headers': 'Content-Type' });
  cleanPairs();

  // Phone side
  if (route === '/' || route === '/add') {
    var ok = q.t && state.pairs[q.t];
    var page = PHONE_PAGE.replace('__CODE__', ok ? String(q.t) : '').replace('__TYPE__', /^(m3u|xtream|stalker)$/.test(q.type || '') ? q.type : 'm3u');
    return send(res, 200, page, 'text/html; charset=utf-8');
  }
  if (route === '/api/submit' && req.method === 'POST') {
    var pair = q.t && state.pairs[q.t];
    if (!pair) return send(res, 403, { error: 'This code has run out. On the TV, open Add playlist again and scan the new QR code.' });
    return readBody(req, 64 * 1024, function (err, body) {
      if (err) return send(res, 400, { error: 'Could not read what was sent.' });
      var data; try { data = JSON.parse(body); } catch (e) { return send(res, 400, { error: 'Could not read what was sent.' }); }
      var c = cleanPlaylist(data);
      if (c.error) return send(res, 400, { error: c.error });
      delete state.pairs[q.t]; // one playlist per scan
      pushEvent('playlist', c.playlist);
      send(res, 200, { ok: true });
    });
  }

  // TV app side: loopback only, so nobody on the network can use the TV as a proxy.
  if (!isLocal(req)) return send(res, 404, { error: 'not found' });
  if (route === '/api/info') return send(res, 200, { ips: lanIPs(), port: state.port, version: '1.0.0' });
  if (route === '/api/pair' && req.method === 'POST') {
    var code = newCode();
    state.pairs = {}; state.pairs[code] = { exp: Date.now() + 15 * 60000 };
    var ip = lanIPs()[0] || '';
    return send(res, 200, { code: code, ip: ip, port: state.port, url: ip ? 'http://' + ip + ':' + state.port + '/add?t=' + code : '' });
  }
  if (route === '/api/events') {
    var since = +q.since || 0;
    var ready = function () { return state.events.filter(function (e) { return e.id > since; }); };
    if (ready().length || q.nowait) return send(res, 200, { events: ready(), last: state.nextId - 1 });
    var done = false;
    var fn = function () { if (done) return; done = true; clearTimeout(t); send(res, 200, { events: ready(), last: state.nextId - 1 }); };
    var t = setTimeout(fn, 25000);
    state.waiters.push(fn);
    req.on('close', function () { done = true; clearTimeout(t); });
    return;
  }
  if (route === '/proxy') return proxy(req, res, q);
  if (route === '/api/epg' && req.method === 'POST') return epg(req, res);
  send(res, 404, { error: 'not found' });
}

function start(cb) {
  if (state.server) return cb && cb(null, { port: state.port });
  var port = BASE_PORT, tries = 0;
  (function listen() {
    var srv = http.createServer(handle);
    srv.on('error', function (e) {
      if (e.code === 'EADDRINUSE' && tries++ < 10) { port++; return listen(); }
      if (cb) cb(e);
    });
    srv.listen(port, '0.0.0.0', function () {
      state.server = srv; state.port = port;
      if (cb) cb(null, { port: port });
    });
  })();
}

module.exports = { start: start, _test: { cleanPlaylist: cleanPlaylist, xmltvTime: xmltvTime } };

if (require.main === module) {
  start(function (err, info) {
    if (err) { console.error(err); process.exit(1); }
    console.log('Reel TV helper on port ' + info.port + ' (LAN ' + lanIPs().join(', ') + ')');
  });
}
