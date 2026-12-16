# Hue Rush on Cloudflare Workers

Solo (offline) and online multiplayer. Everything is free-plan friendly.

## Deploy (about 3 minutes)
1. Install Node.js 18+ from nodejs.org
2. In this folder run:

       npx wrangler login
       npx wrangler deploy

3. Open the URL it prints, e.g. https://hue-rush.YOURNAME.workers.dev  (change `name` in wrangler.toml if taken)

The Durable Object bindings (ROOM, LOBBY) and the migration are declared in `wrangler.toml`.
You do not add anything by hand in the dashboard. The "No Durable Object found" message in the
dashboard binding dialog just means no deploy has happened yet.

## Play
- **New solo game / Continue solo**: runs in your browser, works with no internet after one visit. Home saves the game.
- **Host online table**: pick who can join (open, ask me first, private). You get a 5-letter code and an invite link.
- **Open tables**: live list of public tables. Tap a free dot to sit in that exact seat.
- **Global chat** on the start page: share your code with one tap, anyone can tap Join.
- **Seats**: tap an empty seat in the table lobby to move. Late joiners can watch, then take over a computer seat.
- **Host tools**: table name, list on/off, approve every joiner, 4-digit PIN, remove a player, seats 2-6, computer players, bot level, house rules.
- **Chat** to everyone or one player, **microphone** (WebRTC), **replay** of the last turn, quick **Home** (keep your seat or leave).
- Reconnects automatically (backoff, heartbeat, re-sync when the tab wakes or the network returns). Tables are saved on the server and survive restarts.
- Bots forget to call HUE 3 times less often than the original (Easy 17%, Normal 8%, Hard 3%). Change `FG` in public/engine.js.

## Wi-Fi, hotspot, Bluetooth
Phones on the same hotspot or Wi-Fi just open the same workers.dev link, as long as that network has internet.
Browsers cannot do Bluetooth game links, so there is no Bluetooth mode.

## Better voice on mobile data (optional, free)
Voice uses public STUN. Strict mobile networks may need a relay:
1. Cloudflare dashboard > Realtime > TURN > create a key
2. `npx wrangler secret put TURN_KEY_ID` and `npx wrangler secret put TURN_KEY_TOKEN`
3. `npx wrangler deploy`

## Files
public/index.html (UI), public/engine.js (rules, bots, tables; shared by browser and server), public/sw.js, manifest, icon
src/worker.js (router, Room and Lobby Durable Objects), wrangler.toml
