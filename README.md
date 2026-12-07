# Herd Havoc

A loud, bouncy lane-pushing barnyard brawl for desktop and mobile browsers.
Send critters down five lanes, shove the enemy pile back, and break through
their barn gate. Every character, sound and piece of art is original and made
in code (canvas drawings plus WebAudio synths), so there are no asset files to license.

- **Modes:** vs bot (easy / normal / hard), 2 players on one screen, online rooms.
- **Languages:** English and Bahasa Indonesia.
- **Hosting:** one Cloudflare Worker (static assets + a Durable Object per online room), within the Workers free plan.

## The rules

| | |
|---|---|
| Barn HP | 20 each |
| Match clock | 2:30, last 30 s is **Frenzy** (energy x2, faster music) |
| Win | Barn HP hits 0, or more HP when time runs out. A tie goes to **sudden death**: next breakthrough wins. |
| Energy | 10 max, refills over time. Cards cost 2 to 6. Your hand of 4 cycles through a 7-card deck. |
| Pushing | Touching critters form a pile. The heavier side pushes the whole pile. Critters shoved back out of their own gate are **booted**. |

## The critters

| Critter | Cost | Weight | Skill |
|---|---|---|---|
| Pip Squad (chicks) | 2 | 1 ×3 | **Brood**: three fast chicks in a row |
| Cotton (lamb) | 2 | 2 | **Fluff Up**: when losing a push, puffs up (+3 weight for 2.5 s) |
| Rocket Billy (goat) | 3 | 3 | **Headbutt**: first contact launches enemies back |
| Kaboom Hog (pig) | 3 | 1 | **Kaboom**: explodes on contact, blasting and stunning enemies |
| Ninja Quack (duck) | 3 | 1 | **Shadow Dash**: teleports through the first enemy line |
| Diva Llama | 4 | 2 | **Spit Shot**: ranged spit makes enemies dizzy (half weight, half speed) |
| Sumo Moo (cow) | 6 | 6 | **Stomp**: first contact stuns every enemy nearby |

Balance lives in `src/game/units.ts` and the constants at the top of `src/game/sim.ts`.

## Controls

- **Touch:** tap a lane on your half to aim, then tap a card. Or drag a card onto a lane.
- **P1 keyboard:** `W`/`S` pick a lane, `1`–`4` send a card.
- **P2 keyboard:** `↑`/`↓` pick a lane, `7`–`0` send a card.
- `Esc` / `P` pauses (local games).

## Development

```bash
npm install
npm run dev          # client with hot reload on http://localhost:5173
npx wrangler dev     # in a second terminal, for online rooms (needs `npm run build` once)
npm run preview      # build + run the real Worker locally on http://localhost:8787
npm run check        # typecheck + tests + build (what CI runs)
```

### Layout

```
src/game/      sim.ts (pure rules), units.ts, bot.ts, view.ts (snapshot format), game.ts (match + juice)
src/render/    renderer.ts (field, HUD, cards), critters.ts (procedural characters), fx.ts (particles, shake)
src/audio/     audio.ts (all SFX and music, synthesized)
src/ui/        app.ts (menus), whatsnew.ts (CHANGELOG parser)
src/net/       online.ts (WebSocket client)
worker/        index.ts (Worker + Room Durable Object)
```

### How online play works

The room creator is the **host** and runs the simulation. The guest sends card
plays and receives ~15 snapshots per second. The Worker only relays messages
through a `Room` Durable Object (`/api/room/<CODE>?role=host|guest`) using the
WebSocket Hibernation API, so idle rooms cost nothing. On the free plan that
fits roughly hundreds of matches per day.

## SEO and sharing

- `index.html` carries the title, description, canonical + `hreflang` (en / id), Open Graph + Twitter card tags,
  `VideoGame` JSON-LD, and a plain-HTML intro that search engines and no-JS browsers can read.
- The Worker (`worker/seo.ts`) serves `/` with the real origin filled in, serves Indonesian metadata on `/?lang=id`,
  and generates `/robots.txt` and `/sitemap.xml`. No domain needs to be configured.
- `public/og-image.png` (1200x630) and the PNG app icons are drawn with the game's own art by `npm run og`
  (needs Playwright with Chromium). Edit `src/og/og.ts` and rerun to change them.

## Changelog and "What's New"

`CHANGELOG.md` is the single source for release notes **and** the in-game
What's New screen. While you work, add bullets under `## [Unreleased]`, each with
an indented `- id:` line holding the Indonesian text. The tests fail if the newest
released version does not match `package.json` or a bullet lacks its `id:` line.
Players see a **NEW** badge until they open the screen, and the current version is
always shown in the bottom-right corner of the game.

## Releasing

Open **Actions → Release → Run workflow** on `main` and pick **patch**, **minor** or **major**. It:

1. bumps `package.json` (e.g. 0.1.0 → 0.1.1 / 0.2.0 / 1.0.0),
2. moves the `Unreleased` notes under the new version with today's date (fails if there are none),
3. runs typecheck, tests and build,
4. commits `chore(release): vX.Y.Z` to `main` and pushes the tag `vX.Y.Z`,
5. creates a GitHub Release with those notes,
6. deploys that tag to Cloudflare Workers.

Locally you can preview a cut with `node scripts/release.mjs patch` (then discard the changes).

## CI/CD

- `.github/workflows/ci.yml`: on every PR and branch push: typecheck, tests, build, Worker dry-run.
- `.github/workflows/release.yml`: manual release (see above), then calls the deploy workflow.
- `.github/workflows/deploy.yml`: deploys a given ref. Called by Release, or run by hand to redeploy any tag.

Merging to `main` does not deploy by itself; production only changes when you cut a release.

### Secrets to add (Settings → Secrets and variables → Actions)

| Secret | Where to get it |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare dashboard → My Profile → API Tokens → Create Token → template **Edit Cloudflare Workers** |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare dashboard → Workers & Pages → right sidebar **Account ID** |

The first deploy creates the `herd-havoc` Worker at
`https://herd-havoc.<your-subdomain>.workers.dev`. To use your own domain, add a
route or custom domain to `wrangler.jsonc`.

## Panduan singkat (Bahasa Indonesia)

1. Tambahkan dua secret di GitHub repo (Settings → Secrets and variables → Actions):
   `CLOUDFLARE_API_TOKEN` (template token **Edit Cloudflare Workers**) dan `CLOUDFLARE_ACCOUNT_ID`.
2. Tulis catatan perubahan di bawah `## [Unreleased]` di `CHANGELOG.md`, lengkap dengan baris `- id:` untuk terjemahan.
3. Untuk rilis: buka **Actions → Release → Run workflow**, pilih **patch**, **minor**, atau **major**.
   Versi otomatis naik, diberi tag, dibuatkan GitHub Release, lalu di-deploy ke Cloudflare Workers.
   Catatannya otomatis tampil di layar **Yang Baru**, dan versinya terlihat di pojok kanan bawah game.
