# AGENTS.md — project context

## What this is

`tanchiki1` is a 2D top-down browser tank arena (Tanki-Online-like): vanilla JavaScript + Canvas 2D, no game engine, no framework. Russian UI. Player fights AI bots in TDM or DM on XML-defined maps. All art is SVG (`currentColor` tinted at runtime) plus canvas drawing.

## Commands

```bash
npm install
npm run dev        # Vite dev server, base '/'
npm run build      # production build to dist/, base '/tanchiki/'
npm run preview
npm run deploy     # gh-pages -d dist (predeploy runs build)
```

- No tests, no lint script. `npm run build` is the only automated sanity check.
- Vite `base` is `/tanchiki/` for builds (`vite.config.mjs`); GitHub remote is `Shlyapov/tanchiki`.
- GitHub Actions deploys `dist/` to Pages on push to `main` (`.github/workflows/deploy.yml`).
- Vite config is `vite.config.mjs` (renamed from `.js` to avoid the ESM-in-CommonJS warning). `package.json` still declares `"type": "commonjs"`; don't add ESM `.js` files under Node without checking this.

## Entry point and loop

`index.html` → `src/js/main.js`:
1. Loads SVGs/audio, builds garage menu (`menu.js`).
2. Start button fetches `public/maps/<id>.xml`, calls `startGame(xmlText, hullId, gunId, mode)`.
3. `game.js` owns the global mutable state `G`, `requestAnimationFrame` loop, `update(dt)` / `render()`, camera, HUD, spawns, win condition. `dt` capped at 0.033 s.

`G` (in `game.js`) holds map, player, allies, bots, bullets, beams, particles, camera, scores, mode, mouse aim, paint image. Almost every module imports `G` from `game.js`, so there are circular imports (`game.js` ⇄ `tank.js`, `physics.js`, `combat.js`, `bots.js`, `menu.js`). That works through ESM hoisting, but do not read `G` at module top level — only inside functions.

## File map

| File | Responsibility |
| --- | --- |
| `src/js/config.js` | `GAME_CONFIG`, `HULLS`, `GUNS` — all balance numbers live here |
| `src/js/props.js` | default shapes/flags for map prop types (`building`, `wall`, `bush`, `water`…) |
| `src/js/maps.js` | map manifest (id, Russian name, XML URL) |
| `src/js/xml-parser.js` | XML → map `{name,w,h,ground,boundary,props,spawns}`; supports `<section>` maps and `<part>` compound props; also polygon helpers |
| `src/js/schema.js` | Zod map validation — **currently unused dead code** |
| `src/js/utils.js` | `clamp`, `TAU`, `rrect`, angle helpers |
| `src/js/tank.js` | `makeTank()` factory, tank stats/state, `drawTank()` (hull+turret into a shared 256×256 offscreen canvas, then effects + UI) |
| `src/js/physics.js` | tank drive/grip, body rotation, OBB-vs-OBB SAT collisions, wall contact impulses/torque, projectile knockback, gun recoil, boundary clamping |
| `src/js/combat.js` | weapons: firing, charge/railgun beams, bullets, ricochet bouncing, flame/freeze streams, Isida heal/damage beams, damage/kills/score, particles, status effects |
| `src/js/bots.js` | bot AI: nav grid + A*, line of sight, role by gun range, target/point-of-interest selection, stuck/unjam handling, Isida healing |
| `src/js/game.js` | orchestration: input, player update, bots update, spawns/respawns, collisions, camera zoom/shake, aim indicator, HUD, game over |
| `src/js/menu.js` | garage cards, hull/gun previews, map list, custom paint upload |
| `src/js/main.js` | wiring DOM buttons/toggles, map fetching |
| `src/js/render/assets.js` | SVG text/image loading, `viewBox` dims, color tint + paint cache |
| `src/js/render/renderHull.js` | hull SVG blit, HP/name/reload bars (UI layer) |
| `src/js/render/renderGun.js` | turret/gun SVG blit, Isida orb |
| `src/js/render/renderProp.js` | map prop drawing by layer/type |
| `src/js/audio/soundManager.js` | Howler wrapper, sound registry (initialized once), loops, cooldowns, world-distance volume |
| `src/js/names.js` | bot name pools + `pickRandomName()` helper |
| `src/styles/*` + `src/style.css` | menu/HUD/overlay/button CSS |

## Key contracts

**Tank object** (`makeTank`): `x,y,angle,turretAngle,turretTurnVel,vx,vy,hull,hullId,gun,gunId,team,name,hp,maxHp,alive,dead,spawnTimer,deathTimer,respawnTimer,r,slowTimer,burnTimer,heatProgress,freezeProgress,cooldown,ammo,clipReloadTimer,isCharging,chargeTime,chargeDuration`. Bots add `_path,_roamGoal,_lockedEnemy,_stuckTimer` etc.

**Turret pivot / muzzle** (used in game, combat, tank rendering):
```
turretX = tank.x + cos(tank.angle) * hull.turretOffsetX
turretY = tank.y + sin(tank.angle) * hull.turretOffsetX
muzzle   = turret + dir(turretAngle) * (hull.turretR * 0.4 + gun.barrel.len)
```
Keep this consistent when editing aiming, firing, recoil, or rendering.

**Gun flags** drive behavior: `isFlame`, `isFreeze`, `isHitscan` + `chargeTime` (railgun), `isIsida`, `splash`, `bounces`, `pellets`, `clipSize`/`clipReload`, `turnRate`, `ideal` (preferred bot range), `recoil`.

**Map object:** `{name, w, h, ground, boundary: Point[], props, spawns}`; boundary is a polygon. Each prop can be `rect`/`circle`/`compound` with `w,h,angle,r,parts`, flags `solid`, `blocksBullets`, `blocksVision`, `layer` (−1 background, 0 ground, 1 walls, 2 bushes), optional `hp`.

**Modes:** `tdm` (player+ally vs bot) and `dm` (free-for-all, bots+allies are all valid targets). Team checks go through `combat.js` helpers (`isFreeForAll`, `isSameTeam`, `canDamageTank`).

**Match:** 240 s, respawn 2 s, first score comparison decides winner; DM shows personal kills/deaths.

## Rendering / assets

- SVG files in `public/assets/{hulls,guns}` use `currentColor`; `getTintedImage()` recolors them into offscreen canvases and caches by key+color+paint id. It returns the uncolored base image while the tint is still loading.
- Player paint: menu uploads an image into `G.paintImage`; tint pipeline overlays it on the white-tinted hull/gun. `clearPaintCache()` must be called when paint changes.
- The map background (ground + grid + boundary clip) is cached once into `mapBgCanvas`; reset it in `startGame`.
- Canvas size equals window pixels (no devicePixelRatio scaling).
- HUD is DOM (`index.html`), not canvas.
- Howler is loaded from a CDN `<script>` tag in `index.html`; the npm `howler` dependency is not imported. `soundManager` falls back to no-ops if Howl is absent.

## Controls

`WASD`/arrows drive, `Z`/`X`, `<`/`>`, or mouse aim turret, `C` centers turret, `Space`/`F`/LMB fire, mouse wheel zoom. Mouse-aim toggle in garage.

## Repo gotchas

- **`node_modules/` and `dist/` are tracked in git** even though `.gitignore` now lists them. `npm ci`/`npm install` and `npm run build` can still dirty tracked files. Don't commit `dist/` or dependency churn unless the task is explicitly about deploy/updates. To fully untrack: `git rm -r --cached dist node_modules`.
- `main.js` builds the garage menu once, after assets finish loading.
- `src/js/schema.js` (Zod map validation) remains unused, kept as groundwork for roadmap item 1.
- Comments and user-facing strings are Russian; keep new text consistent.
- Current uncommitted work (do not discard): hull geometry tweaks for hornet/hunter (SVG + config), gun rebalance (hammer pellets/clip, turn rates), projectile impact/torque and recoil physics, offscreen tank rendering with freeze/burn overlays, combat changes, plus cleanup (deleted legacy `sound.js`, deduped `pickRandomName`, one-time sound init, `.gitignore`, `vite.config.mjs`).

## Roadmap / working agreement (from `памятка.docx`)

The user's memo asks for every request about roadmap item **1–8** to be answered with:
1. **Best implementation approach** — concrete architecture, tools, data structures, integration order against this codebase.
2. **Why this approach** — pros/trade-offs, FPS/performance impact, scalability, compatibility with existing systems (paint, smooth turret, aim alignment, TDM/DM).
3. **Preparation** — files/modules to inspect, data contracts to fix, risks, smallest MVP first step.

Roadmap items:
1. Add lightweight libraries (math/vectors, audio, particles, UI helpers, validation).
2. Graphics improvements: SVG, lighting, animated objects.
3. Refactor/reduce code into modules.
4. Better tank movement physics.
5. Fix small bugs/edge cases/UX.
6. Full garage, account, database, M0–M3 upgrades.
7. In-match drops/buffs (heal, armor, damage, speed, crystals).
8. Multiplayer (WebSocket/WebRTC, server tick rate, prediction/interpolation, anti-cheat).

## Verification checklist after changes

- `npm run build` succeeds.
- `npm run dev`, start a match on at least one map in both TDM and DM.
- Check: spawning, driving/turning, turret aim, each gun type, collisions with walls/tanks, death/respawn, HUD score/time, menu -> game -> menu/restart flow, custom paint on/off.
