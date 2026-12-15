/* Twenty-Nine engine. Runs inside the Cloudflare Durable Object (online) and in the browser (offline solo).
   Plain script: sets globalThis.T29. No DOM, no imports. */
(function (g) {
  const R = ['J', '9', 'A', '10', 'K', 'Q', '8', '7'], P = { J: 3, 9: 2, A: 1, 10: 1 }, SUITS = 'SHDC';
  const enc = c => c.s + c.r, team = p => p % 2;
  const clean = s => String(s || '').replace(/[<>&"'`]/g, '').trim().slice(0, 12) || 'Player';
  function makeTable(out, o) {
    o = o || {};
    const defN = ['Ari', 'Kai', 'Mira', 'Dev'], names = defN.slice();
    const seats = [0, 1, 2, 3].map(() => ({ h: 0, c: 0, afk: 0, pid: '' }));
    const G = { score: (o.score || [0, 0]).slice(), dealer: o.dealer == null ? 2 : o.dealer, hands: [[], [], [], []], trick: [], pts: [0, 0], bid: 0, bidder: -1, trump: null, revealed: false, askedBy: -1, turn: -1, msg: '', last: null, end: null };
    let hostPid = '', ph = 'lobby', dead = false, pend = null, pt = 0, nextRes = null;
    const sleep = ms => new Promise((r, j) => setTimeout(() => dead ? j(0) : r(), ms));
    const hostSeat = () => { const hi = seats.findIndex(s => s.h && s.pid === hostPid); if (hi >= 0) return seats[hi].c ? hi : -1; return seats.findIndex(s => s.h && s.c); };
    function snap(i) {
      return { t: 'state', me: i, nm: names, hu: seats.map(x => x.h ? (x.c ? 2 : 1) : 0), ph, host: hostSeat(), solo: !!o.solo, auto: o.auto || 0,
        bid: G.bid, bidder: G.bidder, rev: G.revealed ? G.trump : null, sec: G.bidder === i ? G.trump : null, pts: G.pts, score: G.score, dealer: G.dealer,
        tr: G.trick.map(e => [e.p, enc(e.c)]), cnt: G.hands.map(h => h.length), turn: G.turn, msg: G.msg, last: G.last, hand: G.hands[i].map(enc),
        ask: pend && pend.p === i ? pend.d : null, end: G.end };
    }
    function push() { if (pt) return; pt = setTimeout(() => { pt = 0; for (let i = 0; i < 4; i++) if (seats[i].h && seats[i].c) out(i, snap(i)); }, 30); }
    const bcast = m => { for (let i = 0; i < 4; i++) if (seats[i].h && seats[i].c) out(i, m); };
    const msg = t => { G.msg = t; push(); };
    const turn = p => { G.turn = p; push(); };
    function claim(pid, name, host, pref) {
      let i = seats.findIndex(s => s.h && s.pid === pid);
      if (i < 0) {
        pref = pref == null ? -1 : +pref;
        i = pref >= 0 && pref < 4 && !seats[pref].h ? pref : host && !seats[0].h ? 0 : [2, 1, 3, 0].find(j => !seats[j].h);
        if (i === undefined) return -1;
        seats[i] = { h: 1, c: 0, afk: 0, pid }; names[i] = clean(name);
      } else if (name) names[i] = clean(name);
      if (host && !hostPid) hostPid = pid;
      return i;
    }
    const hasPid = pid => seats.some(s => s.h && s.pid === pid);
    const pidOf = i => (seats[i] && seats[i].h) ? seats[i].pid : '';
    function move(i, to) {
      to = +to; if (ph !== 'lobby' || !(to >= 0 && to < 4) || to === i || seats[to].h || !seats[i].h) return false;
      seats[to] = seats[i]; names[to] = names[i]; seats[i] = { h: 0, c: 0, afk: 0, pid: '' }; names[i] = defN[i]; push(); return true;
    }
    function kick(i) { const p = pidOf(i); if (p) leave(i); return p; }
    function info() { const hs = hostSeat(), f = hs >= 0 ? hs : seats.findIndex(x => x.h); return { ph, hu: seats.map(x => x.h ? (x.c ? 2 : 1) : 0), names: names.slice(), host: f >= 0 ? names[f] : '' }; }
    function conn(i, c) {
      const s = seats[i]; if (!s.h) return;
      s.c = c ? 1 : 0; if (c) s.afk = 0;
      if (pend && pend.p === i) { clearTimeout(pend.t); const q = pend; q.t = setTimeout(() => q.done(null), c ? 60000 : 20000); }
      push();
    }
    function leave(i) { if (seats[i].pid === hostPid) hostPid = ''; seats[i] = { h: 0, c: 0, afk: 0, pid: '' }; names[i] = defN[i]; if (pend && pend.p === i) pend.done(null); push(); }
    function msgIn(i, m) {
      if (!m || typeof m !== 'object' || !seats[i].h) return;
      if (m.t === 'act') { if (pend && pend.p === i && pend.d.k === m.k) pend.done(m.v); }
      else if (m.t === 'start') { if (ph === 'lobby' && i === hostSeat()) begin(); }
      else if (m.t === 'next') { if (nextRes) nextRes(); }
      else if (m.t === 'leave') leave(i);
      else if (m.t === 'chat') {
        const to = +m.to, tx = String(m.text || '').slice(0, 200); if (!tx) return;
        for (let j = 0; j < 4; j++) if (seats[j].h && seats[j].c && (to < 0 || to === j || j === i)) out(j, { t: 'chat', f: i, n: names[i], to: to >= 0 ? to : -1, text: tx });
      }
    }
    function mk() { const d = []; for (const s of SUITS) for (const r of R) d.push({ s, r }); for (let i = 31; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [d[i], d[j]] = [d[j], d[i]]; } return d; }
    const suitScore = (h, s) => { const cs = h.filter(c => c.s == s); return cs.reduce((a, c) => a + (P[c.r] || 0), 0) * 2 + cs.length * 1.6 + (cs.some(c => c.r == 'J') ? 2 : 0); };
    const aiStr = p => Math.round(11 + Math.max(...SUITS.split('').map(s => suitScore(G.hands[p], s))) / 3);
    const aiSuit = p => SUITS.split('').reduce((m, s) => suitScore(G.hands[p], s) > suitScore(G.hands[p], m) ? s : m);
    function aiBid(p, cur) { let m = aiStr(p) + (Math.random() * 3 | 0) - 1; if (G.bidder >= 0 && team(G.bidder) == team(p)) m -= 3; const b = Math.max(16, cur + 1); return m >= b ? b : 0; }
    const isT = c => G.revealed && c.s == G.trump;
    const beats = (a, b) => isT(a) != isT(b) ? isT(a) : a.s != b.s ? false : R.indexOf(a.r) < R.indexOf(b.r);
    const curWin = () => G.trick.reduce((w, e) => beats(e.c, w.c) ? e : w);
    function legal(p) {
      const h = G.hands[p]; if (!G.trick.length) return { cards: h, canAsk: false };
      const f = h.filter(c => c.s == G.trick[0].c.s); if (f.length) return { cards: f, canAsk: false };
      if (G.askedBy === p) { const t = h.filter(c => c.s == G.trump); return { cards: t.length ? t : h, canAsk: false }; }
      if (!G.revealed) { const n = h.filter(c => c.s != G.trump); return { cards: n.length ? n : h, canAsk: true }; }
      return { cards: h, canAsk: false };
    }
    function reveal(p) { G.revealed = true; G.askedBy = p; msg(`${names[p]} revealed trump: ${{ S: '♠', H: '♥', D: '♦', C: '♣' }[G.trump]}`); }
    function aiPlay(p) {
      const L = legal(p), h = G.hands[p], tr = G.revealed ? G.trump : null, cs = L.cards;
      const v = c => P[c.r] || 0, pw = c => (c.s == tr ? 20 : 0) + 8 - R.indexOf(c.r);
      const lo = a => a.reduce((m, c) => v(c) * 3 + pw(c) < v(m) * 3 + pw(m) ? c : m);
      const nt = a => { const x = a.filter(c => c.s != tr); return x.length ? x : a; };
      if (!G.trick.length) {
        const j = cs.find(c => c.r == 'J' && c.s != G.trump); if (j) return j;
        if (tr && team(p) == team(G.bidder)) { const t = cs.find(c => c.s == tr && v(c) >= 2); if (t) return t; }
        const a = cs.filter(c => c.s != G.trump), b = a.length ? a : cs, sc = x => v(x) * 4 - h.filter(y => y.s == x.s).length;
        return b.reduce((m, c) => sc(c) < sc(m) ? c : m);
      }
      const w = curWin(), mine = team(w.p) == team(p), pts = G.trick.reduce((s, e) => s + v(e.c), 0);
      if (L.canAsk && h.some(c => c.s == G.trump) && !mine && (pts > 0 || p == G.bidder || Math.random() < .35)) return 'ask';
      if (mine) { const safe = G.trick.length == 3 || w.c.r == 'J', a = nt(cs); return safe ? a.reduce((m, c) => v(c) > v(m) ? c : m) : lo(a); }
      const win = cs.filter(c => beats(c, w.c));
      if (win.length) return win.reduce((m, c) => pw(c) < pw(m) ? c : m);
      return lo(nt(cs));
    }
    function askHuman(p, d, ms) {
      return new Promise(res => {
        const q = { p, d }; q.done = v => { if (pend === q) { clearTimeout(q.t); pend = null; res(v); push(); } };
        q.t = setTimeout(() => q.done(null), ms); pend = q; push();
      });
    }
    async function act(p, d) {
      const s = seats[p];
      if (s.h) { const v = await askHuman(p, d, s.c ? (s.afk ? 8000 : 60000) : 20000); if (v !== null && v !== undefined) { s.afk = 0; return v; } s.afk = 1; }
      else await sleep(d.k == 'play' ? 700 : d.k == 'bid' ? 800 : 500);
      return d.k == 'bid' ? aiBid(p, d.cur) : d.k == 'trump' ? aiSuit(p) : aiPlay(p);
    }
    async function bidding() {
      const out_ = [0, 0, 0, 0]; let p = (G.dealer + 1) % 4, cur = 0; G.bid = 0; G.bidder = -1;
      while (cur < 28) {
        const a = out_.filter(x => !x).length; if (!a || (G.bidder >= 0 && a == 1)) break;
        if (!out_[p] && p !== G.bidder) {
          turn(p); msg(`${names[p]} is bidding…`);
          let b = +await act(p, { k: 'bid', cur, by: G.bidder }) || 0; if (b < 16 || b <= cur || b > 28) b = 0;
          if (b) { cur = b; G.bid = b; G.bidder = p; msg(`${names[p]} bid ${b}`); } else { out_[p] = 1; msg(`${names[p]} passed`); }
          await sleep(600);
        }
        p = (p + 1) % 4;
      }
      if (G.bidder < 0) { G.bidder = G.dealer; G.bid = 16; msg(`Everyone passed. ${names[G.dealer]} takes 16.`); await sleep(1000); }
    }
    async function getPlay(p) {
      let L = legal(p);
      while (true) {
        turn(p); if (!seats[p].h) msg(`${names[p]} to play`); else msg(`${names[p]} to play`);
        const r = await act(p, { k: 'play', ok: L.cards.map(enc), ask: L.canAsk });
        if (r === 'ask' && L.canAsk) { reveal(p); await sleep(700); L = legal(p); continue; }
        const c = typeof r == 'string' ? L.cards.find(x => enc(x) === r) : r;
        if (c && L.cards.includes(c)) return c;
        const f = aiPlay(p); if (f === 'ask') { reveal(p); L = legal(p); continue; } return f;
      }
    }
    async function play() {
      let lead = (G.dealer + 1) % 4;
      for (let t = 0; t < 8; t++) {
        G.trick = []; G.askedBy = -1;
        for (let k = 0; k < 4; k++) {
          const p = (lead + k) % 4, c = await getPlay(p);
          G.hands[p] = G.hands[p].filter(x => x !== c);
          if (!G.revealed && c.s == G.trump) reveal(p);
          G.trick.push({ p, c }); push(); await sleep(320);
        }
        const w = curWin(), n = G.trick.reduce((s, e) => s + (P[e.c.r] || 0), 0) + (t == 7 ? 1 : 0);
        G.pts[team(w.p)] += n; G.last = { t: G.trick.map(e => [e.p, enc(e.c)]), w: w.p, n };
        msg(`${names[w.p]} took the trick (+${n})`); turn(-1);
        await sleep(1000); bcast({ t: 'fx', k: 'sw', w: w.p }); await sleep(480);
        G.trick = []; push(); lead = w.p;
      }
    }
    async function newHand() {
      G.dealer = (G.dealer + 1) % 4; Object.assign(G, { bid: 0, bidder: -1, trump: null, revealed: false, pts: [0, 0], trick: [], askedBy: -1, last: null, end: null });
      const d = mk(); G.hands = [0, 1, 2, 3].map(i => d.slice(i * 4, i * 4 + 4)); const rest = [0, 1, 2, 3].map(i => d.slice(16 + i * 4, 20 + i * 4));
      ph = 'play'; msg(`${names[G.dealer]} deals. ${names[(G.dealer + 1) % 4]} bids first.`); await sleep(900);
      await bidding();
      let t = await act(G.bidder, { k: 'trump' }); if (typeof t != 'string' || t.length != 1 || !SUITS.includes(t)) t = aiSuit(G.bidder);
      G.trump = t; msg(`${names[G.bidder]} chose trump in secret.`);
      for (let i = 0; i < 4; i++) G.hands[i].push(...rest[i]); push(); await sleep(900);
      await play();
      const bt = team(G.bidder), made = G.pts[bt] >= G.bid; G.score[bt] += made ? 1 : -1;
      const w = G.score.findIndex(s => s >= 6), l = G.score.findIndex(s => s <= -6), over = w >= 0 ? w : l >= 0 ? 1 - l : -1;
      G.end = { bt, bid: G.bid, got: G.pts[bt], pts: G.pts.slice(), score: G.score.slice(), over, made }; ph = 'end'; G.turn = -1; push();
      await new Promise(res => { nextRes = () => { nextRes = null; res(); }; if (o.auto) setTimeout(() => nextRes && nextRes(), o.auto); });
      if (over >= 0) G.score = [0, 0];
    }
    function begin() { if (ph !== 'lobby') return; ph = 'play'; (async () => { try { while (!dead) await newHand(); } catch (e) { } })(); push(); }
    return { claim, conn, msgIn, begin, snap, hasPid, pidOf, move, kick, info, hostSeat, touch: push, stop() { dead = true; if (pend) pend.done(null); } };
  }
  g.T29 = { makeTable, clean };
})(globalThis);
