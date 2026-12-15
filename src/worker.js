// Twenty-Nine online.
//  /ws?room=CODE     -> Room  (one Durable Object per table; runs the game engine)
//  /lobby            -> Lobby (one global Durable Object: public table list + global chat)
import '../public/engine.js';
const T29 = () => globalThis.T29;
const clean = s => T29().clean(s);
const err = m => JSON.stringify({ t: 'err', m, fatal: 1 });

export class Room {
  constructor(state, env) {
    this.env = env; this.ws = new Map(); this.wait = new Map(); this.banned = new Set();
    this.T = null; this.idle = 0; this.rt = 0; this.hb = 0; this.code = '';
    this.cfg = { vis: 'public', approve: false, locked: false };
  }

  init() {
    const out = (i, m) => {
      const w = this.ws.get(i); if (!w) return;
      if (m.t === 'state') {
        m.cfg = this.cfg;
        if (this.T && i === this.T.hostSeat()) m.reqs = [...this.wait].map(([p, x]) => ({ p, n: x.name }));
      }
      try { w.send(JSON.stringify(m)); } catch (e) {}
    };
    this.T = T29().makeTable(out, { auto: 10000 });
    this.hb = setInterval(() => this.doReg(), 25000);
  }

  async doReg() {
    if (!this.T || !this.code) return;
    const pub = this.cfg.vis === 'public' && this.ws.size > 0, i = this.T.info();
    const body = pub ? { code: this.code, host: i.host, names: i.names, hu: i.hu, ph: i.ph, approve: this.cfg.approve, locked: this.cfg.locked } : { code: this.code, del: 1 };
    try { await this.env.LOBBY.get(this.env.LOBBY.idFromName('global')).fetch('https://lobby/reg', { method: 'POST', body: JSON.stringify(body) }); } catch (e) {}
  }
  reg() { if (this.rt) return; this.rt = setTimeout(() => { this.rt = 0; this.doReg(); }, 1200); }
  touch() { if (this.T) this.T.touch(); this.reg(); }

  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    const u = new URL(req.url), q = u.searchParams;
    const [cl, sv] = Object.values(new WebSocketPair());
    sv.accept();
    const reply = () => new Response(null, { status: 101, webSocket: cl });
    const fail = m => { try { sv.send(err(m)); sv.close(1000, 'x'); } catch (e) {} return reply(); };
    const pid = (q.get('pid') || '').replace(/[^\w-]/g, '').slice(0, 40) || 'p' + Math.random().toString(36).slice(2);
    const name = q.get('n') || '', create = q.get('c') === '1', pref = q.has('s') ? parseInt(q.get('s'), 10) : -1;
    this.code = (q.get('room') || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
    if (this.banned.has(pid)) return fail('You were removed from this table.');
    if (!this.T) {
      if (!create) return fail('Table not found. Check the code and try again.');
      this.cfg = { vis: q.get('v') === 'private' ? 'private' : 'public', approve: q.get('a') === '1', locked: false };
      this.init();
    }
    const ctx = { sv, pid, seat: -1, name: clean(name), pref };
    sv.addEventListener('message', ev => this.onMessage(ctx, ev));
    const gone = () => this.onGone(ctx);
    sv.addEventListener('close', gone); sv.addEventListener('error', gone);

    if (!this.T.hasPid(pid) && !create) {
      if (this.cfg.locked) return fail('This table is locked by the host.');
      if (this.cfg.approve) {
        if (this.T.hostSeat() < 0) return fail('The host is away right now. Try again in a moment.');
        ctx.timer = setTimeout(() => { if (this.wait.get(pid) === ctx) { this.wait.delete(pid); this.touch(); try { sv.send(err('The host did not reply.')); sv.close(1000, 'x'); } catch (e) {} } }, 90000);
        this.wait.set(pid, ctx);
        try { sv.send('{"t":"wait"}'); } catch (e) {}
        this.touch();
        return reply();
      }
    }
    if (!this.seatIn(ctx, create)) return fail('This table is full.');
    return reply();
  }

  seatIn(ctx, create) {
    const seat = this.T.claim(ctx.pid, ctx.name, create, ctx.pref);
    if (seat < 0) return false;
    ctx.seat = seat;
    const old = this.ws.get(seat);
    this.ws.set(seat, ctx.sv);
    if (old && old !== ctx.sv) { try { old.close(4000, 'replaced'); } catch (e) {} }
    clearTimeout(this.idle);
    this.T.conn(seat, true);
    this.reg();
    return true;
  }

  onGone(ctx) {
    if (ctx.seat < 0) { if (this.wait.get(ctx.pid) === ctx) { clearTimeout(ctx.timer); this.wait.delete(ctx.pid); this.touch(); } return; }
    if (this.ws.get(ctx.seat) !== ctx.sv) return;
    this.ws.delete(ctx.seat);
    if (this.T) this.T.conn(ctx.seat, false);
    this.doReg();
    if (!this.ws.size) this.idle = setTimeout(() => {
      if (this.ws.size || !this.T) return;
      this.T.stop(); this.T = null; clearInterval(this.hb); this.wait.clear(); this.doReg();
    }, 120000);
  }

  onMessage(ctx, ev) {
    if (typeof ev.data !== 'string' || ev.data.length > 6000) return;
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    const sv = ctx.sv;
    if (m.t === 'ping') { try { sv.send('{"t":"pong"}'); } catch (e) {} return; }
    if (ctx.seat < 0 || !this.T) return;               // waiting for approval: ignore everything else
    const host = ctx.seat === this.T.hostSeat();
    switch (m.t) {
      case 'rtc': { const to = +m.to, w = this.ws.get(to); if (w && to !== ctx.seat) { try { w.send(JSON.stringify({ t: 'rtc', from: ctx.seat, d: m.d })); } catch (e) {} } return; }
      case 'sit': { const from = ctx.seat, to = +m.seat; if (this.T.move(from, to)) { this.ws.delete(from); ctx.seat = to; this.ws.set(to, sv); this.touch(); } return; }
      case 'cfg': if (host) { this.cfg = { vis: m.vis === 'private' ? 'private' : 'public', approve: !!m.approve, locked: !!m.locked }; this.touch(); } return;
      case 'kick': if (host) {
        const t = +m.seat; if (t === ctx.seat) return;
        const pid = this.T.pidOf(t), w = this.ws.get(t); if (!pid) return;
        this.banned.add(pid); this.T.kick(t); this.ws.delete(t);
        if (w) { try { w.send(err('You were removed by the host.')); w.close(1000, 'x'); } catch (e) {} }
        this.touch();
      } return;
      case 'admit': if (host) {
        const x = this.wait.get(String(m.p)); if (!x) return;
        this.wait.delete(x.pid); clearTimeout(x.timer);
        if (m.ok && !this.cfg.locked && this.seatIn(x, false)) { /* seated */ }
        else { try { x.sv.send(err(m.ok ? 'The table is full or locked.' : 'The host declined your request.')); x.sv.close(1000, 'x'); } catch (e) {} }
        this.touch();
      } return;
      default: this.T.msgIn(ctx.seat, m); if (m.t === 'start' || m.t === 'leave') this.reg();
    }
  }
}

export class Lobby {
  constructor(st, env) {
    this.st = st; this.chat = []; this.tables = {};
    this.ready = st.blockConcurrencyWhile(async () => {
      this.chat = (await st.storage.get('chat')) || [];
      this.tables = (await st.storage.get('tables')) || {};
    });
    st.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }
  list() {
    const now = Date.now(), out = [];
    for (const [c, t] of Object.entries(this.tables)) { if (now - t.ts > 100000) delete this.tables[c]; else out.push(t); }
    return out.slice(0, 40);
  }
  bc(m) { const s = JSON.stringify(m); for (const w of this.st.getWebSockets()) { try { w.send(s); } catch (e) {} } }
  async fetch(req) {
    await this.ready;
    const u = new URL(req.url);
    if (u.pathname === '/reg') {
      const d = await req.json(), code = String(d.code || '').replace(/[^a-z0-9]/g, '').slice(0, 8);
      if (code) {
        if (d.del) delete this.tables[code];
        else this.tables[code] = { code, host: clean(d.host), names: (d.names || []).slice(0, 4).map(clean), hu: (d.hu || []).slice(0, 4).map(x => x | 0), ph: d.ph === 'lobby' ? 'lobby' : 'play', approve: !!d.approve, locked: !!d.locked, ts: Date.now() };
        await this.st.storage.put('tables', this.tables);
        this.bc({ t: 'tables', list: this.list(), online: this.st.getWebSockets().length });
      }
      return new Response('ok');
    }
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    const [cl, sv] = Object.values(new WebSocketPair());
    this.st.acceptWebSocket(sv); sv.serializeAttachment({ t: 0 });
    sv.send(JSON.stringify({ t: 'hello', chat: this.chat, tables: this.list(), online: this.st.getWebSockets().length }));
    return new Response(null, { status: 101, webSocket: cl });
  }
  async webSocketMessage(ws, data) {
    await this.ready;
    if (typeof data !== 'string' || data.length > 1000) return;
    let m; try { m = JSON.parse(data); } catch (e) { return; }
    if (m.t !== 'chat') return;
    const a = ws.deserializeAttachment() || {}, now = Date.now();
    if (now - (a.t || 0) < 1500) { try { ws.send('{"t":"slow"}'); } catch (e) {} return; }
    const text = String(m.text || '').trim().slice(0, 200); if (!text) return;
    ws.serializeAttachment({ t: now });
    const e = { n: clean(m.n), text, ts: now };
    this.chat.push(e); if (this.chat.length > 60) this.chat.shift();
    await this.st.storage.put('chat', this.chat);
    this.bc({ t: 'chat', ...e });
  }
  webSocketClose(ws) { try { ws.close(); } catch (e) {} }
  webSocketError(ws) { try { ws.close(); } catch (e) {} }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/ws') {
      const code = (u.searchParams.get('room') || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
      if (code.length < 4) return new Response('Bad table code', { status: 400 });
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch(req);
    }
    if (u.pathname === '/lobby') return env.LOBBY.get(env.LOBBY.idFromName('global')).fetch(req);
    return env.ASSETS.fetch(req);
  }
};
