# Hue Rush on Cloudflare Workers

UNO-style card game. Plays fully offline (solo vs bots) and online (host a table, friends join with a 4-letter code or link).

## Deploy (free plan works)
1. Install Node.js 18+ from nodejs.org
2. In this folder run:
       npx wrangler login
       npx wrangler deploy
3. Open the URL it prints, e.g. https://hue-rush.YOURNAME.workers.dev

Change `name` in wrangler.toml if the name is taken.

## Online features
- Host a table -> 4-letter code + invite link (?t=CODE). Anyone with it joins; strangers can be approved/declined by the host.
- "Find tables" on the home screen lists open tables from all players (global lobby).
- Pick your seat in the lobby. Empty seats are bots. Mid-game join fills empty seats.
- Chat: everyone or whisper to one player. Voice: peer-to-peer WebRTC (public STUN; strict NATs may fail without TURN).
- Replay button re-animates the last turn. Home button leaves instantly.
- The engine runs in a Durable Object per code: reloads, dropped signal, reconnects don't lose the game. Auto-reconnect with backoff, heartbeat, re-sync on tab wake.
- A disconnected player is replaced by a bot after 20s and gets their seat back on return.
- Idle tables are removed 2 minutes after the last player leaves.
- Bot HUE-forget rate is 2/3 (catch them with the CATCH! button for +2 draw).

## Files
public/index.html, engine.js (rules + bots, shared by browser and server), sw.js, manifest, icon
src/worker.js (router + Room Durable Object + Lobby Durable Object), wrangler.toml
