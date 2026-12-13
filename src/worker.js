// Twenty-Nine online: Worker routes /ws to one Durable Object per table code.
// The Durable Object runs the game engine (public/engine.js) so the game keeps going
// when someone reloads, loses signal or reconnects.
import '../public/engine.js';

export class Room {
  constructor(state, env) { this.ws = new Map(); this.T = null; this.idle = 0; }

  init() {
    const out = (i, m) => { const w = this.ws.get(i); if (w) { try { w.send(JSON.stringify(m)); } catch (e) {} } };
    this.T = globalThis.T29.makeTable(out, { auto: 10000 });
  }

  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    const u = new URL(req.url);
    const [cl, sv] = Object.values(new WebSocketPair());
    sv.accept();
    const reply = () => new Response(null, { status: 101, webSocket: cl });
    const fail = m => { try { sv.send(JSON.stringify({ t: 'err', m, fatal: 1 })); sv.close(1000, 'x'); } catch (e) {} return reply(); };
    const pid = (u.searchParams.get('pid') || '').replace(/[^\w-]/g, '').slice(0, 40) || 'p' + Math.random().toString(36).slice(2);
    const name = u.searchParams.get('n') || '', create = u.searchParams.get('c') === '1';

    if (!this.T) { if (!create) return fail('Table not found. Check the code and try again.'); this.init(); }
    const seat = this.T.claim(pid, name, create);
    if (seat < 0) return fail('This table is full.');

    const old = this.ws.get(seat);
    this.ws.set(seat, sv);
    if (old && old !== sv) { try { old.close(4000, 'replaced'); } catch (e) {} }
    clearTimeout(this.idle);

    sv.addEventListener('message', ev => {
      if (typeof ev.data !== 'string' || ev.data.length > 6000) return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'ping') { try { sv.send('{"t":"pong"}'); } catch (e) {} return; }
      if (m.t === 'rtc') { // voice chat signalling relay
        const to = +m.to, w = this.ws.get(to);
        if (w && to !== seat) { try { w.send(JSON.stringify({ t: 'rtc', from: seat, d: m.d })); } catch (e) {} }
        return;
      }
      if (this.T) this.T.msgIn(seat, m);
    });
    const gone = () => {
      if (this.ws.get(seat) !== sv) return;
      this.ws.delete(seat);
      if (this.T) this.T.conn(seat, false);
      if (!this.ws.size) this.idle = setTimeout(() => { if (!this.ws.size && this.T) { this.T.stop(); this.T = null; } }, 120000);
    };
    sv.addEventListener('close', gone);
    sv.addEventListener('error', gone);
    this.T.conn(seat, true);
    return reply();
  }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/ws') {
      const code = (u.searchParams.get('room') || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
      if (code.length < 4) return new Response('Bad table code', { status: 400 });
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch(req);
    }
    return env.ASSETS.fetch(req);
  }
};
