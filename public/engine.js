/* Hue Rush engine. Runs inside the Cloudflare Durable Object (online) and in the browser (solo).
   Plain script, no DOM, no imports. Sets globalThis.HR.
   Cards are [color, value]: color 0-3 or 'w'; value '0'-'9','B','F','+2','P','P4'. */
(function (g) {
  const COL = ['Rose', 'Gold', 'Teal', 'Violet'], DISP = { B: '⊘', F: '⇄', '+2': '+2', P: '✦', P4: '+4' };
  const AVS = ['🦊', '🐙', '🦉', '🐲', '🤖', '🐼', '🐸', '🦄', '👾', '🐯', '🐵', '🦁', '🐱', '🐶', '🐰', '🐧'];
  const BN = ['Nova', 'Pixel', 'Echo', 'Zed', 'Juno', 'Kit', 'Mox'], BA = ['🐼', '🐸', '🦄', '👾', '🐯', '🐵', '🦁'];
  const FG = [0.5, 0.25, 0.08].map(x => x / 3); // chance a bot forgets to call HUE (Easy/Normal/Hard): cut by two thirds
  const TR = { Nova: { atk: 3 }, Pixel: { w: -3 }, Echo: { col: 1.2 }, Zed: { atk: 1.5 }, Juno: {} };
  const clean = (s, d) => String(s == null ? '' : s).replace(/[<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16) || (d == null ? 'Player' : d);
  const shuf = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const K = c => c[0] + ':' + c[1];
  const SK = c => (c[0] === 'w' ? 9 : c[0]) * 20 + (isNaN(c[1]) ? { B: 10, F: 11, '+2': 12, P: 13, P4: 14 }[c[1]] : +c[1]);
  const nm = c => c[0] === 'w' ? (c[1] === 'P' ? 'Prism' : 'Prism +4') : COL[c[0]] + ' ' + (DISP[c[1]] || c[1]);
  function mkDeck() {
    const d = [];
    for (let c = 0; c < 4; c++) { d.push([c, '0']); for (let v = 1; v <= 9; v++) d.push([c, '' + v], [c, '' + v]); for (const v of ['B', 'F', '+2']) d.push([c, v], [c, v]); }
    for (let i = 0; i < 4; i++) d.push(['w', 'P'], ['w', 'P4']);
    return shuf(d);
  }
  const E = () => ({ k: 'e', pid: '', n: '', a: '', cid: 0, afk: 0, w: 0 });

  function makeTable(out, o, saved) {
    o = o || {};
    const now = () => Date.now();
    const G = saved || { ph: 'lobby', cfg: { max: 4, fill: 1, diff: 1, jmp: 0, dup: 0, listed: 1, appr: 0, pin: '', name: '' }, host: '', seats: [], specs: {}, ban: [], ok: [], deck: [], disc: [], hands: [], cur: 0, dir: 1, col: 0, only: null, hue: null, log: [], end: null, eid: 0, cid: 0, gid: 0, t0: 0 };
    if (!saved) for (let i = 0; i < G.cfg.max; i++) G.seats.push(E());
    G.hue = null;
    const R = { conn: {}, req: new Map(), rid: 0, last: {}, T: {}, dead: false, tdl: 0, tot: 0, tk: 0 };
    const N = () => G.seats.length, top = () => G.disc[G.disc.length - 1];
    const seatOf = pid => G.seats.findIndex(s => s.k === 'h' && s.pid === pid);
    const isMem = pid => !!pid && (seatOf(pid) >= 0 || !!G.specs[pid]);
    const humans = () => G.seats.filter(s => s.k === 'h').map(s => s.pid).concat(Object.keys(G.specs));
    const live = () => humans().filter(p => R.conn[p]);
    const nameOf = pid => { const i = seatOf(pid); return i >= 0 ? G.seats[i].n : G.specs[pid] ? G.specs[pid].n : ''; };
    const cidOf = pid => { const i = seatOf(pid); return i >= 0 ? G.seats[i].cid : G.specs[pid] ? G.specs[pid].cid : 0; };
    const pidByCid = c => { for (const s of G.seats) if (s.k === 'h' && s.cid === c) return s.pid; for (const p in G.specs) if (G.specs[p].cid === c) return p; return ''; };
    const step = k => (((G.cur + G.dir * k) % N()) + N()) % N();
    const okc = c => c[0] === 'w' || c[0] === G.col || c[1] === top()[1];
    const sortH = h => h.sort((a, b) => SK(a) - SK(b));
    const err = (pid, m) => out(pid, { t: 'toast', m });

    let pt = 0;
    function push() {
      if (pt || R.dead) return;
      pt = setTimeout(() => { pt = 0; if (R.dead) return; for (const p of Object.keys(R.conn)) out(p, snap(p)); if (o.onChange) o.onChange(); }, 40);
    }
    function evt(k, p, x) { const e = Object.assign({ id: ++G.eid, k, p }, x); G.log.push(e); if (G.log.length > 14) G.log.shift(); push(); return e; }
    function botName(used) {
      for (const i of shuf(BN.map((_, i) => i))) if (!used.has(BN[i])) { used.add(BN[i]); return [BN[i], BA[i]]; }
      const x = 'Bot' + (Math.random() * 90 + 10 | 0); return [x, '🤖'];
    }
    const usedNames = () => new Set(G.seats.map(s => s.n));

    /* ---------- membership ---------- */
    function join(pid, name, av, x) {
      x = x || {}; name = clean(name); av = AVS.includes(av) ? av : '🦊';
      if (G.ban.includes(pid)) return { err: 'The host removed you from this table.' };
      const i = seatOf(pid);
      if (i >= 0) { G.seats[i].n = name; G.seats[i].a = av; push(); return { ok: 1 }; }
      if (G.specs[pid]) { G.specs[pid].n = name; G.specs[pid].a = av; push(); return { ok: 1 }; }
      if (R.req.has(pid)) return { wait: 1 };
      const first = !G.host || !isMem(G.host);
      if (!first) {
        if (G.cfg.pin && !G.ok.includes(pid) && String(x.pin || '') !== G.cfg.pin) return { err: x.pin ? 'Wrong PIN.' : 'This table needs a PIN.', pin: 1 };
        if (G.cfg.appr && !G.ok.includes(pid)) { R.req.set(pid, { id: ++R.rid, n: name, a: av }); push(); return { wait: 1 }; }
      }
      admit(pid, name, av, x.seat == null ? -1 : +x.seat, first);
      return { ok: 1 };
    }
    function admit(pid, name, av, seat, host) {
      if (host) G.host = pid;
      const cid = ++G.cid, free = s => G.ph === 'lobby' ? s.k === 'e' : s.k === 'b';
      let at = -1;
      if (seat >= 0 && seat < N() && free(G.seats[seat])) at = seat; else if (G.ph === 'lobby') at = G.seats.findIndex(s => s.k === 'e');
      if (at >= 0) take(at, pid, name, av, cid); else G.specs[pid] = { n: name, a: av, cid };
      push();
    }
    function take(i, pid, name, av, cid) {
      const w = G.seats[i].w; G.seats[i] = { k: 'h', pid, n: name, a: av, cid, afk: 0, w: G.ph === 'lobby' ? 0 : w };
      if (G.ph === 'play' && G.cur === i) sched();
    }
    function toBot(i) {
      const s = G.seats[i], b = botName(usedNames()); G.seats[i] = { k: 'b', pid: '', n: b[0], a: b[1], cid: 0, afk: 0, w: s.w };
      if (G.ph === 'play' && G.cur === i) sched();
    }
    function fixHost() {
      if (G.host && isMem(G.host) && (R.conn[G.host] || !live().length)) return;
      const c = live().find(p => seatOf(p) >= 0) || live()[0];
      if (c) G.host = c; else if (!isMem(G.host)) G.host = humans()[0] || '';
    }
    function remove(pid) {
      const i = seatOf(pid);
      if (i >= 0) { if (G.ph === 'lobby') G.seats[i] = E(); else toBot(i); }
      delete G.specs[pid]; R.req.delete(pid); delete R.conn[pid];
      if (pid === G.host) { G.host = ''; fixHost(); }
      if (G.ph === 'play' && !live().length) { clearTimeout(R.T.turn); R.T.turn = 0; }
      push();
    }
    function conn(pid, c) {
      if (c) { R.conn[pid] = 1; out(pid, snap(pid)); } else delete R.conn[pid];
      const i = seatOf(pid);
      if (i >= 0 && c) G.seats[i].afk = 0;
      clearTimeout(R.T.host);
      if (pid === G.host && !c) R.T.host = setTimeout(() => { if (!R.conn[G.host]) { fixHost(); push(); } }, 25000);
      if (G.ph === 'play') { if (!live().length) { clearTimeout(R.T.turn); R.T.turn = 0; } else if (!R.T.turn || i === G.cur) sched(); }
      push();
    }

    /* ---------- snapshots ---------- */
    function snap(pid) {
      const i = seatOf(pid);
      if (i < 0 && !G.specs[pid]) return { t: 'wait' };
      const t = now(), pl = G.ph !== 'lobby', H = G.hue, me = pid === G.host;
      const s = {
        t: 'state', ph: G.ph, me: i, cid: cidOf(pid), host: me, hcid: cidOf(G.host), solo: !!o.solo, gid: G.gid,
        cfg: { max: G.cfg.max, fill: G.cfg.fill, diff: G.cfg.diff, jmp: G.cfg.jmp, dup: G.cfg.dup, listed: G.cfg.listed, appr: G.cfg.appr, pin: G.cfg.pin ? (me ? G.cfg.pin : '*') : '', name: G.cfg.name },
        seats: G.seats.map((x, j) => ({ k: x.k, n: x.n, a: x.a, cid: x.cid, c: x.k === 'h' ? (R.conn[x.pid] ? 1 : 0) : 1, cnt: pl && G.hands[j] ? G.hands[j].length : 0, w: x.w, afk: x.afk })),
        specs: Object.keys(G.specs).map(p => ({ n: G.specs[p].n, a: G.specs[p].a, cid: G.specs[p].cid, c: R.conn[p] ? 1 : 0 })),
        req: me ? [...R.req.values()].map(r => ({ id: r.id, n: r.n, a: r.a })) : []
      };
      if (pl) Object.assign(s, {
        cur: G.cur, dir: G.dir, col: G.col, top: top(), prev: G.disc.length > 1 ? G.disc[G.disc.length - 2] : null,
        hand: i >= 0 ? G.hands[i] : [], only: G.only && G.only.p === i ? G.only.k : null,
        tr: R.tdl ? Math.max(0, R.tdl - t) : 0, tt: R.tot, el: G.t0 ? t - G.t0 : 0,
        hue: H ? { p: H.p, f: H.f, ms: Math.max(0, H.t0 + H.ms - t), ca: Math.max(0, H.t0 + H.ca - t) } : null,
        log: G.log, end: G.end
      });
      return s;
    }
    function info() {
      const hc = live().length;
      return { name: G.cfg.name || ((nameOf(G.host) || 'Player') + "'s table"), hn: nameOf(G.host), h: hc, mx: N(), dots: G.seats.map(s => s.k === 'h' ? 2 : s.k === 'b' ? 1 : 0), ph: G.ph, ap: G.cfg.appr ? 1 : 0, pin: G.cfg.pin ? 1 : 0, sp: Object.keys(G.specs).length, listed: !!G.cfg.listed && hc > 0 };
    }

    /* ---------- messages ---------- */
    function msgIn(pid, m) {
      if (!m || typeof m !== 'object') return;
      const i = seatOf(pid), t = now();
      if (R.req.has(pid)) return;
      if (!isMem(pid)) return;
      const rl = (key, ms) => { const k2 = pid + key; if (R.last[k2] && t - R.last[k2] < ms) return true; R.last[k2] = t; return false; };
      switch (m.t) {
        case 'play': {
          if (G.ph !== 'play' || i < 0) break;
          const kk = String(m.k), c = G.hands[i].find(x => K(x) === kk); if (!c) break;
          if (G.cur !== i) {
            const tp = top();
            if (!G.cfg.jmp || c[0] === 'w' || c[0] !== tp[0] || c[1] !== tp[1] || (G.only && G.only.p === G.cur)) break;
            G.cur = i; G.only = null;
          } else if (!okc(c) || (G.only && G.only.k !== kk)) break;
          G.seats[i].afk = 0; doPlay(i, c, m.col); break;
        }
        case 'draw': if (G.ph === 'play' && G.cur === i && !(G.only && G.only.p === i)) { G.seats[i].afk = 0; drawTurn(i); } break;
        case 'pass': if (G.ph === 'play' && G.cur === i && G.only && G.only.p === i) { G.seats[i].afk = 0; evt('keep', i, { txt: G.seats[i].n + ' keeps it and passes' }); pass(i); } break;
        case 'hue': if (G.hue && G.hue.p === i && !G.hue.f) { clearHue(); evt('hue', i, { txt: G.seats[i].n + ' called HUE!' }); } break;
        case 'catch': {
          const H = G.hue; if (!H || i < 0 || H.p === i || G.ph !== 'play') break;
          if (!H.f && t - H.t0 < H.ca) break;
          const v = H.p; clearHue(); if (G.hands[v].length === 1) { drawN(v, 2); evt('catch', v, { by: i, n: 2, txt: G.seats[i].n + ' caught ' + G.seats[v].n + '! They draw 2' }); }
          break;
        }
        case 'forfeit': if (o.solo && G.ph === 'play' && i >= 0) finish(G.seats.findIndex((s, j) => j !== i)); break;
        case 'start': if (pid === G.host) begin(pid); break;
        case 'again': if (pid === G.host && G.ph === 'end') deal(); break;
        case 'lobby': if (pid === G.host && (G.ph === 'end' || G.ph === 'play')) toLobby(); break;
        case 'cfg': if (pid === G.host) setCfg(m.c || {}, pid); break;
        case 'sit': {
          const s = +m.s; if (!(s >= 0 && s < N())) break;
          const target = G.seats[s];
          if (G.ph === 'lobby') { if (target.k !== 'e') break; const me2 = i >= 0 ? G.seats[i] : null, sp = G.specs[pid]; const rec = me2 ? { n: me2.n, a: me2.a, cid: me2.cid } : sp; if (!rec) break; if (i >= 0) G.seats[i] = E(); delete G.specs[pid]; take(s, pid, rec.n, rec.a, rec.cid); }
          else { if (i >= 0 || target.k !== 'b' || !G.specs[pid]) break; const sp = G.specs[pid]; delete G.specs[pid]; take(s, pid, sp.n, sp.a, sp.cid); evt('sit', s, { txt: sp.n + ' took over ' + 'a seat' }); }
          push(); break;
        }
        case 'stand': if (i >= 0) { const s = G.seats[i]; G.specs[pid] = { n: s.n, a: s.a, cid: s.cid }; if (G.ph === 'lobby') G.seats[i] = E(); else toBot(i); push(); } break;
        case 'leave': remove(pid); break;
        case 'kick': {
          if (pid !== G.host) break; const p = pidByCid(+m.cid); if (!p || p === pid) break;
          remove(p); G.ban.push(p); out(p, { t: 'err', m: 'The host removed you from this table.', fatal: 1 }); break;
        }
        case 'appr': {
          if (pid !== G.host) break;
          for (const [p, r] of R.req) if (r.id === m.id) {
            R.req.delete(p);
            if (m.ok) { G.ok.push(p); if (G.ok.length > 60) G.ok.shift(); admit(p, r.n, r.a, -1, false); }
            else { out(p, { t: 'err', m: 'The host declined your request.', fatal: 1 }); delete R.conn[p]; }
            push(); break;
          }
          break;
        }
        case 'chat': {
          const tx = String(m.text || '').replace(/[<>]/g, '').trim().slice(0, 200); if (!tx || rl('c', 700)) break;
          const to = +m.to, f = cidOf(pid), n = nameOf(pid);
          for (const p of live()) if (!(to > 0) || cidOf(p) === to || p === pid) out(p, { t: 'chat', f, n, to: to > 0 ? to : -1, text: tx });
          break;
        }
        case 'emo': {
          const e = m.e | 0; if (e < 0 || e > 5 || rl('e', 600)) break;
          for (const p of live()) out(p, { t: 'emo', cid: cidOf(pid), s: i, e });
          if (o.solo && i >= 0 && Math.random() < 0.6) { const bs = G.seats.map((s, j) => j).filter(j => G.seats[j].k === 'b'); if (bs.length) { const j = bs[Math.random() * bs.length | 0]; setTimeout(() => { if (!R.dead) for (const p of live()) out(p, { t: 'emo', cid: 0, s: j, e: Math.random() * 6 | 0 }); }, 700); } }
          break;
        }
        case 'rtc': { const to = pidByCid(+m.to); if (to && to !== pid && R.conn[to]) out(to, { t: 'rtc', from: cidOf(pid), d: m.d }); break; }
      }
    }
    function setCfg(c, pid) {
      const lob = G.ph === 'lobby', idle = lob || G.ph === 'end';
      if ('name' in c) G.cfg.name = clean(c.name, '').slice(0, 16);
      if ('listed' in c) G.cfg.listed = c.listed ? 1 : 0;
      if ('appr' in c) G.cfg.appr = c.appr ? 1 : 0;
      if ('pin' in c) G.cfg.pin = String(c.pin || '').replace(/\D/g, '').slice(0, 4);
      if (idle) {
        if ('fill' in c) G.cfg.fill = c.fill ? 1 : 0;
        if ('diff' in c) G.cfg.diff = Math.max(0, Math.min(2, c.diff | 0));
        if ('jmp' in c) G.cfg.jmp = c.jmp ? 1 : 0;
        if ('dup' in c) G.cfg.dup = c.dup ? 1 : 0;
      }
      if (lob && 'max' in c) {
        const n = Math.max(2, Math.min(6, c.max | 0));
        if (n > N()) while (N() < n) G.seats.push(E());
        else if (n < N()) {
          const ex = G.seats.slice(n).filter(s => s.k === 'h'), fl = []; for (let j = 0; j < n; j++) if (G.seats[j].k === 'e') fl.push(j);
          if (ex.length > fl.length) { err(pid, 'Ask players to stand up first, then lower the seat count.'); push(); return; }
          ex.forEach(s => { G.seats[fl.shift()] = s; }); G.seats.length = n;
        }
        G.cfg.max = n;
      }
      push();
    }

    /* ---------- game flow ---------- */
    function begin(pid) {
      if (G.ph !== 'lobby') return;
      const occ = G.seats.filter(s => s.k !== 'e').length;
      if (!G.cfg.fill && occ < 2) return err(pid, 'Need at least 2 players. Turn on computer players or wait for a friend.');
      if (G.cfg.fill) { const used = usedNames(); G.seats.forEach(s => { if (s.k === 'e') { const b = botName(used); Object.assign(s, { k: 'b', n: b[0], a: b[1], pid: '', cid: 0 }); } }); }
      else G.seats = G.seats.filter(s => s.k !== 'e');
      deal();
    }
    function deal() {
      clearHue(); G.gid++; G.deck = mkDeck(); G.hands = G.seats.map(() => []);
      for (const h of G.hands) for (let k = 0; k < 7; k++) h.push(G.deck.pop());
      let t; for (; ;) { t = G.deck.pop(); if (t[0] === 'w' || isNaN(t[1])) G.deck.unshift(t); else break; }
      G.disc = [t]; G.col = t[0]; G.dir = 1; G.only = null; G.end = null; G.log = []; G.t0 = now(); G.ph = 'play';
      G.hands.forEach(sortH); G.seats.forEach(s => { s.afk = 0; });
      G.cur = o.solo ? Math.max(0, G.seats.findIndex(s => s.k === 'h')) : (Math.random() * N() | 0);
      evt('start', G.cur, { txt: G.seats[G.cur].n + ' goes first' });
      sched();
    }
    function toLobby() {
      clearTimeout(R.T.turn); R.T.turn = 0; R.tdl = 0; clearHue(); R.tk++;
      G.ph = 'lobby'; G.seats = G.seats.map(s => s.k === 'b' ? E() : s);
      while (N() < G.cfg.max) G.seats.push(E());
      G.hands = []; G.disc = []; G.deck = []; G.end = null; G.log = []; G.only = null; push();
    }
    function takeCard() { if (!G.deck.length) { const t = G.disc.pop(); G.deck = shuf(G.disc); G.disc = [t]; } return G.deck.pop(); }
    function drawN(i, n) { let d = 0; for (; d < n; d++) { const c = takeCard(); if (!c) break; G.hands[i].push(c); } sortH(G.hands[i]); return d; }
    function clearHue() { clearTimeout(R.T.hue); G.hue = null; }
    function sched() {
      clearTimeout(R.T.turn); R.T.turn = 0; R.tdl = 0; const tk = ++R.tk;
      if (R.dead || G.ph !== 'play' || !live().length) return;
      const i = G.cur, s = G.seats[i], mine = G.only && G.only.p === i; let ms;
      if (s.k === 'b') ms = (mine ? 800 : 1000) + Math.random() * 600; else if (!R.conn[s.pid]) ms = 6000; else ms = s.afk ? 8000 : 20000;
      R.tot = ms; R.tdl = now() + ms; R.T.turn = setTimeout(() => { if (tk === R.tk) fire(i); }, ms); push();
    }
    function fire(i) {
      if (G.ph !== 'play' || G.cur !== i) return;
      const s = G.seats[i];
      if (s.k === 'b' || !R.conn[s.pid]) return botMove(i);
      s.afk = 1; if (G.only && G.only.p === i) pass(i); else drawTurn(i);
    }
    const bc = h => { const n = [0, 0, 0, 0]; h.forEach(c => { if (c[0] !== 'w') n[c[0]]++; }); const m = Math.max(...n); return m ? n.indexOf(m) : Math.random() * 4 | 0; };
    function botMove(i) {
      const h = G.hands[i], s = G.seats[i];
      if (G.only && G.only.p === i) { const c = h.find(x => K(x) === G.only.k); if (c) return doPlay(i, c, bc(h)); G.only = null; return pass(i); }
      const cs = h.filter(okc); if (!cs.length) return drawTurn(i);
      if (G.cfg.diff === 0) return doPlay(i, cs[Math.random() * cs.length | 0], bc(h));
      const nx = G.hands[step(1)].length, hard = G.cfg.diff === 2, t = TR[s.n] || {};
      const sc = c => {
        let v = Math.random() * (hard ? 0.5 : 2);
        if (c[0] === 'w') return v - 4 + (t.w || 0) + (h.length <= 2 || (hard && nx <= 2) ? 6 : 0);
        v += h.filter(x => x[0] === c[0]).length * (0.5 + (t.col || 0));
        v += isNaN(c[1]) ? ((nx <= 2 ? 5 : 1) + (t.atk || 0) + (hard && nx <= 3 ? 3 : 0)) : 0; return v;
      };
      cs.sort((a, b) => sc(b) - sc(a)); doPlay(i, cs[0], bc(h));
    }
    function pass(i) { G.only = null; G.cur = step(1); sched(); }
    function drawTurn(i) {
      const s = G.seats[i]; let c, n = 0;
      do { c = takeCard(); if (!c) break; G.hands[i].push(c); n++; } while (G.cfg.dup && !okc(c));
      sortH(G.hands[i]);
      if (!c) { evt('draw', i, { n: 0, txt: 'No cards left to draw', pass: 1 }); return pass(i); }
      if (!okc(c)) { evt('draw', i, { n, txt: s.n + ' drew ' + n + ' and passes', pass: 1 }); return pass(i); }
      G.only = { p: i, k: K(c) }; evt('draw', i, { n, txt: s.n + ' drew ' + n + (s.k === 'b' || !R.conn[s.pid] ? '' : ': play it or keep it') }); sched();
    }
    function doPlay(i, c, col) {
      const s = G.seats[i], h = G.hands[i], prev = top();
      h.splice(h.indexOf(c), 1); G.disc.push(c);
      if (c[0] === 'w') col = (col >= 0 && col < 4) ? col | 0 : bc(h);
      G.col = c[0] === 'w' ? col : c[0]; G.only = null;
      const kk = c[1] === 'P4' ? 4 : c[1] === '+2' ? 2 : 0; let skip = 0, tg = -1, x = '';
      if (c[1] === 'B') { skip = 1; tg = step(1); x = 'B'; }
      else if (c[1] === 'F') { G.dir *= -1; if (N() === 2) { skip = 1; tg = step(1); } x = 'F'; }
      else if (kk) { tg = step(1); drawN(tg, kk); skip = 1; x = 'D'; }
      const txt = s.n + ' played ' + nm(c) + (c[0] === 'w' ? ' → ' + COL[col] : '') + (kk ? ', ' + G.seats[tg].n + ' draws ' + kk : c[1] === 'B' ? ', ' + G.seats[tg].n + ' is blocked' : '');
      const e = evt('play', i, { c, col: G.col, prev, tg, n: kk, x, txt });
      if (G.hue && G.hue.f) clearHue();
      if (!h.length) return finish(i);
      if (h.length === 1) startHue(i, e);
      G.cur = step(1 + skip); sched();
    }
    function startHue(i, e) {
      clearHue(); const s = G.seats[i];
      if (s.k === 'b' || !R.conn[s.pid]) {
        if (Math.random() < FG[G.cfg.diff]) {
          G.hue = { p: i, f: 1, t0: now(), ms: 3000, ca: 0 }; e.txt += ' · ' + s.n + ' forgot HUE!';
          R.T.hue = setTimeout(() => { if (G.hue && G.hue.p === i) { G.hue = null; push(); } }, 3000);
        } else { e.txt += ' · ' + s.n + ': HUE!'; e.hu = 1; }
      } else {
        G.hue = { p: i, f: 0, t0: now(), ms: 3500, ca: 1500 };
        R.T.hue = setTimeout(() => {
          if (G.hue && G.hue.p === i) { G.hue = null; if (G.hands[i].length === 1) { drawN(i, 2); evt('pen', i, { n: 2, txt: s.n + ' forgot HUE! Draws 2' }); } push(); }
        }, 3500);
      }
    }
    function finish(w) {
      clearTimeout(R.T.turn); R.T.turn = 0; R.tdl = 0; R.tk++; clearHue(); G.only = null; G.ph = 'end';
      const order = [w].concat(G.seats.map((_, i) => i).filter(i => i !== w).sort((a, b) => G.hands[a].length - G.hands[b].length));
      G.seats[w].w++; G.end = { w, order, left: G.hands.map(h => h.length), ms: now() - G.t0 };
      evt('win', w, { txt: G.seats[w].n + ' wins!' });
    }

    if (G.ph === 'play' && !G.hands.length) G.ph = 'lobby';
    return {
      join, conn, msgIn, snap, info, G,
      save: () => JSON.stringify(G),
      has: () => humans().length > 0,
      live: () => live().length,
      stop() { R.dead = true; clearTimeout(R.T.turn); clearTimeout(R.T.hue); clearTimeout(R.T.host); clearTimeout(pt); }
    };
  }
  g.HR = { makeTable, clean, AVS, FG, COL, DISP, nm };
})(globalThis);
