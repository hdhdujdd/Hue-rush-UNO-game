# Twenty-Nine on Cloudflare Workers

Offline solo + online tables for friends and strangers.

## Deploy / update (free plan works)
    npx wrangler login      (first time only)
    npx wrangler deploy
Updating an existing deployment is the same command: it adds the new `Lobby` Durable Object automatically
(migration v2 in wrangler.toml). If you deploy from GitHub, just push these files.

## Features
- Home screen: public table list (live), join-by-code, global chat (write #CODE and a Join button appears)
- Host options: public or private (code-only), approve each player, lock table, remove (ban) players
- Choose your seat: pick a computer seat in the table list or in the table lobby; partner sits opposite
- Reconnect-safe: engine runs server-side; reloads, signal drops and tab sleeps resume your seat
- Offline: solo play works with no internet (cached after first visit)
- Table chat (everyone or one player) and peer-to-peer voice (needs STUN; strict networks may block it)

## Files
public/index.html, engine.js (shared rules + bots), sw.js, manifest, icon
src/worker.js  (Room + Lobby Durable Objects, router), wrangler.toml
twenty-nine-offline.html  single-file solo version (open by double-click)
