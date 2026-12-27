# 56 card table

A web version of 56 (Fifty Six), the six-player partnership card game from Kerala. Play with friends, and virtual players fill any empty seats.

- One to six people per table, on phones or laptops
- A laptop can be the shared table while each phone holds its owner's hand
- Bids can be spoken, such as "plus one spade", and each player has their own voice, male or female as they choose
- Voice and video calls between the players, with each picture on that player's place at the table
- Tap a card to play it, or drag it onto the table. Cards you cannot play are dimmed
- One box for a table code: a new code creates a table, a waiting table can be joined, and a running game can be watched without seeing any hand
- One player sits at one table at a time. If a player leaves, the game ends for everyone. If a phone goes to sleep, the game waits
- Virtual players think ahead by trying many possible deals. They see only their own cards and what is public, and need no AI service or key

## Run it

On a Mac, double-click `start.command`. It needs [Bun](https://bun.sh), or Node.js, which it uses to fetch Bun.

Anywhere else, with Bun installed:

```sh
bun install
bun api/index.tsx       # then open http://localhost:5656 on the same computer
```

Phones on the same Wi-Fi join by scanning the QR code, which gives the computer's network address. If the computer asks whether to allow incoming connections, allow them. Keep the shared table open at `localhost`, because browsers allow the microphone only there or on https.

## Calls

Press **Call** at the top to start a call, or **Join** when others are already talking. A bar then shows **Mute**, the camera and **Leave**. You can also tap somebody's picture to enlarge it, silence that person or hide their video, for yourself only. Bids by voice are off while you are in a call.

Browsers give a page the microphone and camera only on `localhost` or https. For phones, open the menu on the computer that runs the game and press **Turn on the secure link for calls**. It uses Cloudflare's free quick tunnel, without an account. If `cloudflared` is not installed, the first use downloads it from Cloudflare's GitHub releases into `.link/`. While the link is on, anyone who has the address can open the game. The address changes each time. It stops when you turn it off or stop the game.

Sound and video go straight between the browsers, so the people in a call can find out each other's internet address. Google's public STUN server helps them find each other. On some mobile networks a direct connection is not possible, and that player cannot be heard.

## Settings

No secrets or accounts are needed. To change a setting, copy `env/env.sample` to `env/env.dev` and edit the copy. `start.command` reads it. Without `start.command`, run `bun --env-file=env/env.dev api/index.tsx`. Git ignores `env/env.dev`, so your own values stay on your computer.

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `5656` | Port the server listens on |
| `SPEED` | `1` | Multiplier for the pauses between moves (smaller is faster) |
| `HOSTED` | `0` | `1` for a public server behind a proxy that sets `X-Real-IP` |
| `GAMES_KEEP_DAYS` | `0` | Removes saved games after so many days; `0` keeps them |
| `THINK` | `500` | How long a virtual player thinks before each move, in milliseconds (more is stronger) |

Open tables and every hand (starting cards, bids and cards played) are saved in MongoDB on the same computer, at `mongodb://127.0.0.1:27017` in a database called `card56`. To use another address or database name, set `MONGO_URL` and `MONGO_DB` in `env/env.dev`, never in a file that Git keeps.

While MongoDB is not running, the game saves to `.tables.json` and `games/` instead (change them with `TABLES_FILE` and `GAMES_DIR`) and moves everything over as soon as MongoDB answers. The hands show everybody's cards, so they stay on this computer and the page never shows them.

To read a game, open one of these on the computer that runs it. Other devices are refused, because the answer has everybody's cards.

- `http://localhost:5656/game/482913` is the latest hand of game 482913, even while it is being played. The screen shows the game's number and the hand.
- `/game/482913/9` is its hand 9, and `/game/482913/all` is every hand.
- A table code works in place of the number, and gives that table's latest game.
- Add `?json` for JSON instead of text.

Each game is one document in the `games` collection, with all its hands inside.

## Folders

One service runs everything: `api` answers the browsers and also sends them the files in `ui`.

| Folder or file | What it holds |
| --- | --- |
| `api/` | The server. `index.tsx` has the tables and connections, `game.ts` the rules and the virtual players, `brain.ts` the workers they think in, and `calls.ts` has the calls and the secure link |
| `api/tests/` | `sim.ts` plays thousands of hands and checks the scoring, `honest.ts` checks that virtual players use only what they may know, and `e2e.cjs` plays full games in a browser |
| `ui/` | What the browser loads: `page.html`, `calls.js`, and `voices/` with the recorded bids, cards and common names: six men's voices, six women's and one for the table |
| `env/` | `env.sample` lists every setting. Your own `env.dev` goes here too, and Git ignores it |
| `tools/` | `make-voices.py` records the voices again, or adds the names of your players. `names.txt` has the common names that every voice can say |
| `start.command` | Starts the game on a Mac and opens it |
| `package.json`, `bun.lock` | The two libraries the server uses |
| `Dockerfile` | Runs the game on a hosting service |
| `CHANGES.md` | What changed in each version |

## Tests

```sh
bun api/tests/sim.ts
bun api/tests/honest.ts
node api/tests/e2e.cjs    # needs Playwright
```

The voices were made with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), a free text-to-speech model under the Apache 2.0 licence. They are plain recordings, so the game needs no AI service to speak.
