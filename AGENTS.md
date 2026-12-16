# AGENTS.md — project context

## What this is

`tanchiki1` is a 2D top-down browser tank arena (Tanki-Online-like): vanilla JavaScript + Canvas 2D, no game engine, no framework. Russian UI. Player fights AI bots in TDM or DM on XML-defined maps. All art is SVG (`currentColor` tinted at runtime) plus canvas drawing.

Current size: ~5 250 lines of JS in 44 files, ~550 lines of CSS in 6 files, 12 maps, 5 hulls, 9 guns. Production bundle is ~100 kB JS (35 kB gzip).

## Commands

```bash
npm install
npm run dev        # Vite dev server, base '/'
npm run build      # production build to dist/, base '/tanchiki/'
npm run preview
npm run deploy     # gh-pages -d dist (predeploy runs build)
```

- **There are no tests and no lint script.** `npm run build` is the only automated check, and it only catches syntax/import errors — not game logic regressions.
- Vite `base` is `/tanchiki/` for builds (`vite.config.mjs`); GitHub remote is `Shlyapov/tanchiki`.
- GitHub Actions deploys `dist/` to Pages on push to `main` (`.github/workflows/deploy.yml`, Node 22).
- Vite config is `vite.config.mjs` (renamed from `.js` to avoid the ESM-in-CommonJS warning). `package.json` still declares `"type": "commonjs"`; don't add ESM `.js` files under Node without checking this.

## Entry point and loop

`index.html` → `src/js/main.js`:
1. `loadAllAssets()` loads every SVG (as image + text + `viewBox` dims) and then calls `buildMenu()`.
2. Start button fetches `public/maps/<id>.xml`, then calls `startGame(xmlText, hullId, gunId, mode)`. `startGame` also accepts an already-parsed map object.
3. `game.js` owns orchestration, the `requestAnimationFrame` loop, `update(dt)` / `render()`, spawns, respawns, camera, win condition. `dt` is capped at 0.033 s.

Game states are `'menu' | 'playing' | 'ended'`. `update()` runs only while `playing`; `render()` runs for `playing` and `ended`. The FPS counter is the DOM element `#fpsCounter`.

**Global state lives in `state.js`**, not `game.js`:
- `G` — `state`, `paintImage`, `map`, `player`, `allies`, `bots`, `bullets`, `beams`, `particles`, `cam{x,y,zoom,targetZoom}`, `shake`, `kills`, `deaths`, `botKills`, `scorePlayer`, `scoreEnemy`, `timeLeft`, `mouseAim`, `mode`, plus `_lastDt` (written by `update`).
- `K` — held key codes; `mouse` — `{x, y, down}`.
- `isFreeForAll()` / `isDmMode()` (same thing; `isDmMode` is a legacy alias).

Moving `G` out of `game.js` removed the old `game.js ⇄ combat/physics/bots` import cycles. Keep it that way: **import `G`/`K`/`mouse` from `state.js`**, and never read `G` at module top level — only inside functions.

## Source layout

Layer rule: `core/` and `systems/` may import `state.js`, `config.js`, `utils.js`, `geometry.js`, `xml-parser.js` and the three barrels (`physics.js`, `combat.js`, `bots.js`) — that barrel import is the established pattern. `render/` and `ui/` may import anything except `game.js`. Only `main.js` imports `game.js`, and only `game.js` imports `render/renderer.js` and drives the per-frame subsystem functions.

| File | Responsibility |
| --- | --- |
| `src/js/main.js` | DOM wiring: start/again/menu buttons, map fetch, mouse-aim toggle |
| `src/js/game.js` | `update()`/`render()` loop, player input & turret, camera follow, tank separation, spawns/respawns, `startGame()`, `endGame()`, engine sounds |
| `src/js/state.js` | `G`, `K`, `mouse`, mode helpers |
| `src/js/config.js` | `GAME_CONFIG`, `HULLS`, `GUNS` — all balance numbers |
| `src/js/props.js` | prop type table: default `shape/size/solid/blocksBullets/layer/hp` |
| `src/js/maps.js` | map manifest (id, Russian name, XML URL) |
| `src/js/xml-parser.js` | XML → map object; `<section>` outline builder; `pointInPolygon`, `closestPointOnSegment` |
| `src/js/utils.js` | `clamp`, `TAU`, `rrect`, `angleLerp`, `angleDiff` |
| `src/js/geometry.js` | `normAngle`, `stepTurretRotation` (accelerated turret turn) |
| `src/js/tank.js` | `makeTank()` factory, palette, `drawTank()` (hull+turret into a shared 256×256 offscreen canvas, then freeze/burn overlay, then UI) |
| `src/js/menu.js` | garage cards, hull/gun preview canvases, map list, custom paint upload |
| `src/js/names.js` | bot name pools + `pickRandomName()` |
| `src/js/physics.js` | **barrel** re-exporting `systems/physics/*` |
| `src/js/combat.js` | **barrel** re-exporting `systems/combat/*` |
| `src/js/bots.js` | **barrel** re-exporting `systems/bot/*` |
| `src/js/core/viewport.js` | canvas + `ctx`, `W`/`H`, resize |
| `src/js/core/camera.js` | `MIN_ZOOM`/`MAX_ZOOM`, `screenToWorld`, `isInCameraView` |
| `src/js/core/input.js` | keyboard/mouse listeners, wheel zoom, held-input reset on blur/tab hide |
| `src/js/core/spawn.js` | spawn point selection, `getAllTanksList`, `respawnTank` |
| `src/js/systems/physics/queries.js` | `toLocalProp`, `pointInProp`, `propBlocksPoint`, `blockedAhead`, `inWater`, `hasLOS`, `pointOutsideBoundary` |
| `src/js/systems/physics/drive.js` | tank drive/grip: longitudinal thrust, lateral grip, hull turn |
| `src/js/systems/physics/hull.js` | hull OBB extents, corners, moment of inertia, contact impulse+torque |
| `src/js/systems/physics/collision.js` | OBB-vs-OBB SAT, hull-vs-prop resolution, boundary clamp |
| `src/js/systems/physics/impulses.js` | projectile/beam knockback, gun recoil |
| `src/js/systems/combat/weapons.js` | reload/clip, flame/freeze streams, railgun charge+beam, `fire()` |
| `src/js/systems/combat/bullets.js` | bullet flight, ricochet bouncing, hit resolution, beams tick |
| `src/js/systems/combat/damage.js` | `damageTank`, `healTank`, `damageProp`, `splashDamage`, burn/freeze statuses |
| `src/js/systems/combat/isida.js` | Isida target lock, heal/drain beam |
| `src/js/systems/combat/particles.js` | spawn helpers + `updateParticles` |
| `src/js/systems/combat/team.js` | `isSameTeam`, `canDamageTank`, `canSplashDamageTank` |
| `src/js/systems/combat/los.js` | line-vs-prop tests, `hasMapLineOfSight` |
| `src/js/systems/combat/sounds.js` | world-distance volume, shot/hit sound-id mapping |
| `src/js/systems/combat/streams.js` | stop a tank's looping weapon sounds |
| `src/js/systems/bot/navGrid.js` | 120 px nav grid (cached), A*, unjam heading |
| `src/js/systems/bot/targeting.js` | role by gun range, enemy/ally/POI selection, roam goals |
| `src/js/systems/bot/movement.js` | per-bot update: steering, drive model, turret, fire decision |
| `src/js/render/renderer.js` | main render pass, map background cache, bullets/beams/particles |
| `src/js/render/renderHull.js` | hull SVG blit, HP/name/reload bars (UI layer) |
| `src/js/render/renderGun.js` | turret/gun SVG blit, Isida orb |
| `src/js/render/renderProp.js` | prop drawing by `type` |
| `src/js/render/assets.js` | SVG text/image loading, `viewBox` dims, tint + paint cache |
| `src/js/render/aim.js` | aim line, obstacle trace, ricochet preview, aim reticle |
| `src/js/ui/hud.js` | DOM HUD updates (time, score, K/D, gun name) |
| `src/js/audio/soundManager.js` | Howler wrapper, sound registry (`initGameSounds`), loops, cooldowns, world volume |

## Key contracts

**Tank object** (`makeTank`, `tank.js`): `x,y,team,name,hull,gun,hullId,gunId,angle,turretAngle,turretTurnVel,hp,maxHp,cooldown,ammo,clipReloadTimer,isCharging,chargeTime,chargeDuration,_isidaFiring,_isidaLockedTarget,_isidaLockedKind,_isidaIdleOrb,alive,dead,spawnTimer,deathTimer,respawnTimer,r,vx,vy,strafe,strafeTimer,slowTimer,burnTimer,heatProgress,freezeProgress`.

Runtime/derived fields added later (never assume they exist on a fresh tank): `hullTurnVel`, `_lastMoveInput`, `_recoilGripTimer`, `_knockbackTimer`, `_uid`, `_streamFireTimer`, `_aimLineLen`, `_lastBurnAttacker`, `_isidaVisual`, plus AI fields on bots (`_path,_repathTimer,_roamGoal,_botMoveAng,_botDriveSpeed,_lockedEnemy,_lockTimer,_poiX/_poiY/_poiHoldTimer,_stuckTimer,_unjamTimer/_unjamAng,_baseAnchorX/_baseAnchorY,_lastKnownEnemyPos`).

`hull` is a **clone** of `HULLS[hullId]` whose `h` is recomputed from the SVG `viewBox` aspect ratio (`tank.js`), so `config.js` `w/h` are only approximate. `r = max(w,h) * 0.45`.

`spawnTimer` doubles as spawn protection: tanks with `spawnTimer > 0` are skipped as damage targets and cannot fire.

`respawnTank` (`core/spawn.js`) deletes every `_`-prefixed key, then `Object.assign`s a fresh `makeTank()` result and sets `spawnTimer = 1.2`. Anything you want to survive death must not be `_`-prefixed.

**Gun object** (`GUNS`): `name,desc,reload,damage,speed,spread,range,barrel{len,w},shellR,color,ideal,recoil,w,h,turnRate` plus optional flags: `splash`, `bounces`, `pellets`, `clipSize`/`clipReload`, `isFlame`, `isFreeze`, `isHitscan`+`chargeTime`, `isIsida`.

Optional fields that combat code reads but `config.js` currently never defines — the code falls back to literals, so define them before relying on them: `id`, `knockback`, `beamCone`, `healPerSec`, `dps`, `leechRatio`, `tickRate`.

**Turret pivot / muzzle.** Canonical geometry (keep new code consistent with this):

```
anchor = (tank.x + cos(tank.angle) * hull.turretOffsetX,
          tank.y + sin(tank.angle) * hull.turretOffsetX)
muzzle = anchor + dir(turretAngle) * (hull.turretR * 0.4 + gun.barrel.len)
```

The anchor is recomputed inline in **8 places** (`game.js`, `render/aim.js` ×2, `tank.js`, `weapons.js` ×3, `isida.js`) on top of the 5 `turretOffsetX` definitions in `config.js`. Muzzle conventions currently disagree: `0.4 * turretR + barrel.len` (aim line, bullets, railgun), `1.1 * turretR + barrel.len` (railgun charge particles), `0.2 * turretR + 0.85 * barrel.len` (Isida beam/orb in `isida.js` + `renderGun.js`). If you touch aiming, firing, recoil or rendering, prefer adding one `getTurretAnchor(t)` / `getMuzzle(t)` helper in `geometry.js` instead of adding a ninth copy.

**Map object:** `{name, w, h, ground, boundary: Point[], props, spawns, sections?}`. `boundary` is a polygon; section-based maps get their outline computed from `<section>` rects and all coordinates shifted so the map starts at 0,0.

**Prop object** (`makeProp` in `xml-parser.js`): `{type,x,y,w,h,angle,shape,filled flags,maxHp,hp}` with `shape` in `rect|circle|compound|poly`, flags `solid`, `blocksBullets`, `blocksVision`, `layer` (−1 background, 0 ground, 1 walls, 2 bushes), `parts[]` for compounds. Prop defaults come from `PROPS` (`props.js`); **an unknown `type` is silently dropped** by `makeProp`.

Prop traps: `isBorder` is checked in 9 places but never set by the parser. `blocksVision` is parsed but effectively unused — `hasMapLineOfSight` short-circuits through `hasLOS`, which only checks `blocksBullets`; only the railgun's `lineIntersectsSegmentProps` path reads `blocksVision`, and only for props that already block bullets. `damageProp` needs `maxHp`, which compound props never get (so they are indestructible). `pointInProp`/`inWater` handle only `rect`/`circle`, while `propBlocksPoint` also handles `poly` and `compound`.

**Modes / teams:** `tdm` (player+ally vs bot) and `dm` (free-for-all). All team checks go through `systems/combat/team.js`; it accepts either tank objects or team strings, and unwraps `bullet.owner`. In DM, `isSameTeam(a,b)` is object identity.

**Match:** 240 s, respawn 2 s, death animation 0.5 s. The match ends **only on the timer** (no frag limit). Then: DM → `kills > botKills`; TDM → `scorePlayer >= scoreEnemy` (a tie counts as a win). TDM score counts bot deaths as player points and any friendly death as enemy points; `G.botKills` counts every kill made by a non-player tank (used for the DM comparison and the results line).

**Audio:** sound ids are registered once in `initGameSounds()`; `playWorldSound()` scales volume by distance to the player and camera zoom. Stream weapons use per-tank loop keys (`flame_loop_${_uid}` etc.) and must be stopped via `stopTankStreamLoops`.

## Rendering / assets

- SVG files in `public/assets/{hulls,guns}` use `currentColor`; `getTintedImage()` recolors them into offscreen canvases sized by the SVG `viewBox` and caches by `key + color + paint id`. It returns the uncolored base image while the tint is still loading.
- Player paint: menu uploads an image into `G.paintImage`; the tint pipeline overlays it and then re-draws only the metal (non-`currentColor`) parts. `clearPaintCache()` must be called when paint changes.
- `menu.js` previews use a **separate** SVG→Blob→Image path, not the tint cache.
- The map background (ground + 100 px grid + boundary clip) is cached once per match into `mapBgCanvas`; reset it via `resetMapBackground()` in `startGame`.
- Canvas size equals window pixels (no `devicePixelRatio` scaling), so the game is soft on HiDPI displays.
- HUD is DOM (`index.html`), not canvas; `updateHUD()` writes 5 text nodes every frame.
- Howler is loaded from a CDN `<script>` in `index.html`; the npm `howler` dependency is not imported. `soundManager` falls back to no-ops if `Howl` is absent.
- The renderer uses `imageSmoothingEnabled = false` and per-object `isInCameraView` culling. Particle rendering is capped at 1 500 per frame.

## Controls

`WASD`/arrows drive, `Z`/`X`, `<`/`>`, or mouse aim turret, `C` centers turret, `Space`/`F`/LMB fire, mouse wheel zoom. Mouse-aim toggle in garage (`#mouseAimToggle`, stored in `G.mouseAim` for the session only — nothing is saved to `localStorage`). Held keys/mouse are released on window blur and tab hide.

## Known traps (verified against the code)

- **Recoil is currently wrong** (`systems/physics/impulses.js`, `applyGunRecoil`): the longitudinal component is added to both `vx` and `vy` without the forward axis, so shots push diagonally. Compare with the correct pattern in `applyProjectileHullImpact` (same file). This is part of the uncommitted work.
- **Isida heal threshold disagrees in three places:** `isida.js` `findIsidaTarget` accepts full-HP allies, `isIsidaTargetStillValid` rejects them, and bot AI (`targeting.js`) uses 95 %. Result: the heal lock is dropped and re-searched every frame.
- **Nav grid cache keys on bot radius** (`navGrid.js`, `ensureNavGrid`). Bots of different hulls have different `r`, so with mixed hulls the whole grid rebuilds several times per second; destroying any prop invalidates it too. Prefer one grid per map sized for the largest hull.
- `damageProp` splices `G.map.props` while callers iterate it. Currently safe only because callers `break` immediately.
- `inWater()` and `hasLOS()` scan every prop on every call; `hasLOS` is called per bot per frame. Fine for ~14 tanks × ~50 props, not for multiplayer scale.
- `main.js` `startGame(...)` is not wrapped in `try/catch`; a malformed map XML in `parseMap` becomes an unhandled rejection with no user feedback.
- `menu.js` rebuilds all cards (new canvases, Blob URLs, Images) on every selection instead of toggling `.sel`.
- `keydown`/`keyup` are global and call `preventDefault` only for `Space`.

## Repo gotchas

- **`node_modules/` (1 689 files) and `dist/` (96 files) are tracked in git** even though `.gitignore` lists them. `npm ci`/`npm install` and `npm run build` can dirty tracked files. Don't commit `dist/` or dependency churn unless the task is explicitly about deploy/updates. To untrack: `git rm -r --cached dist node_modules`.
- `node_modules` and `dist` noise makes `git status` and review harder; check `git status --short` before every commit.
- The working tree may contain uncommitted gameplay tweaks — currently recoil/torque in `impulses.js`, muzzle-position refactor in `weapons.js`, Isida heal targeting in `isida.js`, ricochet preview push-out in `aim.js`. **Never discard uncommitted changes**; read `git diff` for those files before editing them.
- Comments and user-facing strings are Russian; keep new text consistent.
- `G.paintImage` is the live paint; the `paintImage` export in `menu.js` is vestigial.

## Roadmap / working agreement (from `памятка.docx`)

The user's memo asks for every request about roadmap item **1–8** to be answered with:
1. **Best implementation approach** — concrete architecture, tools, data structures, integration order against this codebase.
2. **Why this approach** — pros/trade-offs, FPS/performance impact, scalability, compatibility with existing systems (paint, smooth turret, aim alignment, TDM/DM).
3. **Preparation** — files/modules to inspect, data contracts to fix, risks, smallest MVP first step.

Roadmap items and current state:
1. Add lightweight libraries (math/vectors, audio, particles, UI helpers, validation). **(Partially done: Howler only; no vector/particle/validation libs.)**
2. Graphics improvements: SVG, lighting, animated objects. **(SVG + tint cache done; no lighting, no DPR, minimal object animation.)**
3. Refactor/reduce code into modules. **(Done: `state/core/systems/render/ui` split; barrels keep the old API. Remaining mix: `tank.js` factory+render, `renderHull.js` hull+HUD, duplicated muzzle math.)**
4. Better tank movement physics. **(Custom drive/grip + SAT + impulses exist; verify recoil, see known traps.)**
5. Fix small bugs/edge cases/UX. **(Partially done: input release on blur, DM frags, railgun obstacle stop, respawn field reset. Open: the traps above.)**
6. Full garage, account, database, M0–M3 upgrades. **(Not started: flat `HULLS`/`GUNS` catalogs, no persistence/economy/upgrade tiers.)**
7. In-match drops/buffs (heal, armor, damage, speed, crystals). **(Not started; burn/freeze statuses are the closest existing foundation.)**
8. Multiplayer (WebSocket/WebRTC, server tick rate, prediction/interpolation, anti-cheat). **(Not started; the singleton `G` + variable-dt rAF simulation is the main blocker.)**

## Verification checklist after changes

- `npm run build` succeeds.
- `npm run dev`, start a match on at least one map in both TDM and DM, plus one `sectioned_complex` match (largest map, most bots).
- Check: spawning, driving/turning, turret aim (mouse on/off), each gun type, collisions with walls/tanks, ricochet off angled props, death/respawn, HUD score/time, menu → game → end → again/menu flow, custom paint on/off, audio loops stopping on death and on match end.
- Because there are no tests, re-read the changed math by hand; `npm run build` will not catch vector/scalar mistakes.

- NEVER use git worktree or create new git branches unless explicitly asked. Always edit files directly in the project root.
