# Twenty-Nine on Cloudflare Workers

Plays fully offline (solo vs computer) and online (host a table, friends join with a code or link).

## Deploy (free plan works)
1. Install Node.js 18+ from nodejs.org
2. In this folder run:
       npx wrangler login
       npx wrangler deploy
3. Open the URL it prints, e.g. https://twenty-nine.YOURNAME.workers.dev

Change `name` in wrangler.toml if the name is taken.

## How online play works
- Host a table -> you get a 4-letter code and an invite link (?t=CODE). Anyone with it can join, even mid-game; empty seats are computer players.
- The game engine runs in a Durable Object (one per code), so reloads, dropped signal and reconnects don't lose the game. Clients auto-reconnect with backoff, send heartbeats, and re-sync on tab wake or when the network returns.
- A player who disappears is replaced by the computer for their turn (after 20s offline / 60s online) and gets their seat back on return.
- Idle tables are removed 2 minutes after the last player leaves.
- Offline: after one visit the page is cached (service worker); solo play works with no internet. Install it from the browser menu ("Add to Home screen").

## Voice chat
Tap Voice to talk. It is peer-to-peer (WebRTC) using public STUN servers; strict corporate/mobile NATs may block it because there is no TURN relay on the free plan.

## Files
public/index.html, engine.js (game rules + bots, shared by browser and server), sw.js, manifest, icon
src/worker.js (router + Durable Object), wrangler.toml
