// Hue Rush online. One Durable Object ("Room") per table code runs the game engine
// (public/engine.js); one global Durable Object ("Lobby") holds the public table list
// and the start-page chat. Room state is saved to storage, so a table survives
// server restarts and everybody's reconnects.
import '../public/engine.js';

const code = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
const wsOnly = req => req.headers.get('Upgrade') !== 'websocket';

function accept(fail) {
  const [cl, sv] = Object.values(new WebSocketPair());
  sv.accept();
  return {
    sv,
    reply: () => new Response(null, { status: 101, webSocket: cl }),
    fail: (m, extra) => { try { sv.send(JSON.stringify(Object.assign({ t: 'err', m, fatal: 1 }, extra || {}))); sv.close(1000, 'x'); } catch (e) { } return new Response(null, { status: 101, webSocket: cl }); }
  };
}

export class Room {
  constructor(state, env) {
    this.state = state; this.env = env; this.ws = new Map(); this.T = null; this.saved = null; this.code = '';
    this.idle = 0; this.saveT = 0; this.repT = 0; this.beat = 0; this.dirty = false;
    state.blockConcurrencyWhile(async () => {
      const [g, c] = await Promise.all([state.storage.get('g'), state.storage.get('code')]);
      if (g) { try { this.saved = JSON.parse(g); } catch (e) { } }
      this.code = c || '';
    });
  }

  make(create) {
    const out = (pid, m) => { const w = this.ws.get(pid); if (w) { try { w.send(JSON.stringify(m)); } catch (e) { } } };
    this.T = globalThis.HR.makeTable(out, { onChange: () => this.changed() }, create ? null : this.saved);
    this.saved = null;
  }

  changed() {
    this.dirty = true;
    if (!this.saveT) this.saveT = setTimeout(() => { this.saveT = 0; this.persist(); }, 1500);
    if (!this.repT) this.repT = setTimeout(() => { this.repT = 0; this.report(); }, 1200);
  }
  persist() {
    if (!this.T || !this.dirty) return; this.dirty = false;
    try { this.state.storage.put('g', this.T.save()); } catch (e) { }
  }
  async report(gone) {
    try {
      const info = this.T && !gone ? this.T.info() : null;
      await this.env.LOBBY.get(this.env.LOBBY.idFromName('global')).fetch('https://lobby/report', { method: 'POST', body: JSON.stringify({ code: this.code, info: info && info.listed ? info : null }) });
    } catch (e) { }
  }

  async fetch(req) {
    if (wsOnly(req)) return new Response('Expected websocket', { status: 426 });
    const u = new URL(req.url), q = u.searchParams, c = code(q.get('room'));
    const { sv, reply, fail } = accept();
    const pid = (q.get('pid') || '').replace(/[^\w-]/g, '').slice(0, 40);
    if (pid.length < 8) return fail('Bad player id. Reload the page.');
    const create = q.get('c') === '1';

    if (!this.T) {
      if (this.saved) this.make(false);
      else if (create) this.make(true);
      else return fail('Table not found. Check the code, or the host may have closed it.', { nf: 1 });
    } else if (create && this.T.has() && !this.T.G.specs[pid] && !this.T.G.seats.some(s => s.pid === pid)) {
      return fail('That code is already taken.', { taken: 1 });
    }
    if (!this.code) { this.code = c; this.state.storage.put('code', c); }

    const r = this.T.join(pid, q.get('n') || '', q.get('a') || '', { create, seat: q.get('s') == null ? -1 : +q.get('s'), pin: q.get('k') || '' });
    if (r.err) return fail(r.err, r.pin ? { pin: 1 } : {});

    const old = this.ws.get(pid);
    this.ws.set(pid, sv);
    if (old && old !== sv) { try { old.close(4000, 'replaced'); } catch (e) { } }
    clearTimeout(this.idle);
    if (!this.beat) this.beat = setInterval(() => this.report(), 30000);

    sv.addEventListener('message', ev => {
      if (typeof ev.data !== 'string' || ev.data.length > 6000) return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'ping') { try { sv.send('{"t":"pong"}'); } catch (e) { } return; }
      if (this.T) this.T.msgIn(pid, m);
    });
    const gone = () => {
      if (this.ws.get(pid) !== sv) return;
      this.ws.delete(pid);
      if (this.T) this.T.conn(pid, false);
      if (!this.ws.size) {
        this.persist(); clearInterval(this.beat); this.beat = 0; this.report(true);
        this.idle = setTimeout(() => this.close(), 10 * 60 * 1000);
      }
    };
    sv.addEventListener('close', gone);
    sv.addEventListener('error', gone);
    this.T.conn(pid, true);
    return reply();
  }

  async close() {
    if (this.ws.size) return;
    if (this.T) { this.T.stop(); this.T = null; }
    clearTimeout(this.saveT); this.saveT = 0; this.saved = null;
    try { await this.state.storage.deleteAll(); } catch (e) { }
    this.code = '';
  }
}

export class Lobby {
  constructor(state, env) { this.socks = new Map(); this.tables = new Map(); this.chat = []; this.id = 0; this.bt = 0; this.ot = 0; }

  list() {
    const t = Date.now(), res = [];
    for (const [c, v] of this.tables) { if (t - v.ts > 100000) { this.tables.delete(c); continue; } res.push(Object.assign({ code: c }, v.info)); }
    return res.sort((a, b) => b.h - a.h).slice(0, 40);
  }
  cast(m) { const s = JSON.stringify(m); for (const [w] of this.socks) { try { w.send(s); } catch (e) { } } }
  castTables() { if (this.bt) return; this.bt = setTimeout(() => { this.bt = 0; this.cast({ t: 'tables', list: this.list() }); }, 400); }
  castOnline() { if (this.ot) return; this.ot = setTimeout(() => { this.ot = 0; this.cast({ t: 'on', n: this.socks.size }); }, 600); }

  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === '/report' && req.method === 'POST') {
      let b; try { b = await req.json(); } catch (e) { return new Response('bad', { status: 400 }); }
      const c = code(b.code); if (!c) return new Response('bad', { status: 400 });
      if (b.info) this.tables.set(c, { info: b.info, ts: Date.now() }); else this.tables.delete(c);
      this.castTables(); return new Response('ok');
    }
    if (wsOnly(req)) return new Response('Expected websocket', { status: 426 });
    const { sv, reply } = accept();
    const q = u.searchParams, meta = { n: HR_clean(q.get('n')), a: (q.get('a') || '🦊').slice(0, 4), last: 0, lastTx: '', lastAt: 0 };
    this.socks.set(sv, meta);
    sv.send(JSON.stringify({ t: 'init', chat: this.chat, list: this.list(), n: this.socks.size }));
    this.castOnline();
    sv.addEventListener('message', ev => {
      if (typeof ev.data !== 'string' || ev.data.length > 800) return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'ping') { try { sv.send('{"t":"pong"}'); } catch (e) { } return; }
      if (m.t === 'who') { meta.n = HR_clean(m.n); meta.a = String(m.a || '🦊').slice(0, 4); return; }
      if (m.t !== 'say') return;
      const t = Date.now(), tx = String(m.text || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
      if (!tx || t - meta.last < 1200 || (tx === meta.lastTx && t - meta.lastAt < 15000)) return;
      meta.last = t; meta.lastTx = tx; meta.lastAt = t;
      const tc = code(m.code), msg = { id: ++this.id, n: meta.n, a: meta.a, text: tx, ts: t };
      if (tc.length >= 4) msg.code = tc;
      this.chat.push(msg); if (this.chat.length > 60) this.chat.shift();
      this.cast({ t: 'say', m: msg });
    });
    const gone = () => { if (this.socks.delete(sv)) this.castOnline(); };
    sv.addEventListener('close', gone); sv.addEventListener('error', gone);
    return reply();
  }
}
const HR_clean = s => globalThis.HR.clean(s);

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/ws') {
      const c = code(u.searchParams.get('room'));
      if (c.length < 4) return new Response('Bad table code', { status: 400 });
      return env.ROOM.get(env.ROOM.idFromName(c)).fetch(req);
    }
    if (u.pathname === '/lobby') return env.LOBBY.get(env.LOBBY.idFromName('global')).fetch(req);
    if (u.pathname === '/api/ice') return ice(env);
    return env.ASSETS.fetch(req);
  }
};

// Optional: Cloudflare's free TURN relay for voice chat on strict mobile networks.
// Set secrets TURN_KEY_ID and TURN_KEY_TOKEN (see README). Without them voice uses STUN only.
async function ice(env) {
  const stun = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
  let servers = stun;
  if (env.TURN_KEY_ID && env.TURN_KEY_TOKEN) {
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: 'Bearer ' + env.TURN_KEY_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 43200 })
      });
      if (r.ok) { const j = await r.json(); if (j.iceServers) servers = [].concat(j.iceServers).map(x => Object.assign({}, x, { urls: [].concat(x.urls).filter(u => !/:53(\?|$)/.test(u)) })); }
    } catch (e) { }
  }
  return new Response(JSON.stringify({ iceServers: servers }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
