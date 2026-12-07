# Voxelcraft

![VoxelCraft Cover](assets/cover.jpg)

A fully playable, Minecraft-inspired 3D voxel sandbox that runs entirely in the
browser. Built with Three.js (vendored locally, so it works offline), procedural
pixel-art textures, and a lot of greedy-meshed cubes.

No build step, no assets to download, no backend.

**Play online:** https://voxelcraft-neap.onrender.com/

## Run it

Serve the folder over HTTP (ES modules + import maps don't work from `file://`):

```bash
cd voxelcraft
node server.mjs
# open http://127.0.0.1:8080
```

Or with Python:

```bash
cd voxelcraft
python -m http.server 8080
```

Then open <http://localhost:8080> and click **Create New World**.

## Features

- **Infinite procedural world** — seeded continents, rolling hills, mountains,
  rivers, beaches, forests, deserts and snowy peaks. Terrain is generated chunk
  by chunk (16×16×128) and streamed around the player.
- **Caves and ores** — 3D-noise cave systems plus coal, iron, gold and diamond
  ore veins, bedrock floor.
- **Greedy meshing** — exposed faces are merged into large quads, ambient
  occlusion is baked into vertex colors, and a tiny shader patch tiles the
  texture atlas across merged quads. Opaque, cutout and water surfaces are
  separate meshes with frustum culling.
- **First-person controls** — pointer-lock mouse look, WASD, sprint, jumping,
  gravity, AABB collision, auto-step-free physics, head bob, swimming and
  drowning.
- **Survival loop** — health, hunger, regeneration, fall damage, apples from
  leaves, respawn, death screen.
- **Creative mode** — flight (F or double-tap Space), unlimited blocks, instant
  mining, full block palette in the inventory.
- **Building** — target highlight, progressive crack overlay, per-block mining
  times, correct drops, plant/cactus removal, placement validation (can't build
  inside yourself), block particles and synthesized sound effects.
- **Full UI** — pixel-art loading/start screens, 9-slot hotbar (wheel + 1–9),
  36-slot inventory with cursor stacks and shift-click, creative palette,
  pause/settings/death screens, toasts, debug overlay (F3), damage and
  underwater overlays.
- **Day/night cycle** — animated sky gradient, sun, moon, stars, drifting voxel
  clouds, fog, and a global light tint on the terrain.
- **Animals** — wandering cows, pigs and sheep with blocky models, leg
  animation and simple obstacle/water avoidance.
- **Saving** — automatic LocalStorage save every 25 s (and on pause/quit) of the
  seed, player, inventory, time of day and a compact block-edit diff. Continue
  from the title screen or reset the world from the pause menu.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Look around |
| W A S D | Move |
| Space | Jump / swim up / fly up |
| Shift | Sprint (hold) / fly down |
| Left click | Mine block |
| Right click | Place block / eat apple |
| 1 – 9, mouse wheel | Select hotbar slot |
| E | Inventory |
| F | Toggle flight (Creative) |
| F3 | Performance overlay |
| Esc | Pause menu |

## Project layout

```
voxelcraft/
  index.html          markup for all screens and HUD
  styles.css          pixel-art UI, start screen art, HUD
  server.mjs          dependency-free static server
  src/
    main.js           bootstrap, state machine, input, main loop
    config.js         tuning constants
    utils.js          hash / RNG / math helpers
    noise.js          seeded Perlin + fBm + ridged noise
    textures.js       procedural atlas, item icons, HUD sprites, cracks
    blocks.js         block registry and fast lookup helpers
    terrain.js        terrain, biomes, caves, ores, trees, plants, spawn
    chunk.js          one chunk of voxel data
    world.js          chunk streaming, edits, meshing, unloading
    mesher.js         greedy mesher with baked AO
    materials.js      atlas materials, shader tiling patch, crack textures
    physics.js        axis-separated AABB voxel collision
    player.js         movement, vitals, ray casting
    interaction.js    mining, placing, eating, particles
    inventory.js      hotbar/backpack stacks and cursor logic
    entities.js       cows, pigs, sheep and wander AI
    sky.js            sky dome, sun/moon, stars, clouds, lighting, fog
    particles.js      pooled block particles
    audio.js          WebAudio synthesized effects
    save.js           LocalStorage helpers
    ui.js             all DOM UI updates
  vendor/
    three.module.js   Three.js r169 (local copy)
    fonts/            Press Start 2P + VT323
```

## Notes

- World settings (render distance, sensitivity, volume, FOV, debug overlay) are
  stored separately from the world save.
- Render distance 3–8 chunks is selectable in Settings. Lower it on slower GPUs.
- All textures, block icons, HUD sprites and sounds are generated at runtime —
  there are no image or audio files besides the two fonts.

## PWA / Android (Play Store) packaging

This build includes PWA support (`manifest.webmanifest`, icons, `sw.js`) so it can be installed or wrapped for Android.

### Publish path (recommended)
1. Confirm the hosted URL works: https://whovswho802-lang.github.io/voxelcraft/
2. Use **PWABuilder** (https://www.pwabuilder.com/) and enter the hosted URL.
3. Generate an **Android** package (AAB) and follow PWABuilder's signing / asset links instructions.
4. Create a Google Play Developer account (one-time fee + identity verification).
5. In Play Console, create an app and upload the signed AAB.
6. Complete store listing (screenshots, feature graphic, description), content rating, privacy policy URL, and testing requirements.

### Notes
- Play Store publishing requires your own Google Play Developer account and cannot be done from this repo alone.
- If you wrap the site as a Trusted Web Activity, keep the hosted URL live and configure Digital Asset Links.
- For a fully offline packaged app, use Capacitor and bundle the `./` static files.

## Multiplayer (rooms)

The server now supports multiplayer rooms (WebSocket) with room codes.

### Run locally
```bash
npm install
npm start
# open http://127.0.0.1:8080
```

### Play
1. Enter your name.
2. Click **Host Room** to create a room (you get a code).
3. Share the code; others enter it and click **Join Room**.
4. Host/join uses the Server field (default: local server). For a public server, use `wss://your-server`.

### Hosting online (needed for multiplayer outside your network)
GitHub Pages hosts only the static client. For real-time multiplayer you must run `server.mjs` on a Node/WebSocket host (Render/Railway/Fly.io/Koyeb/VPS). Set `HOST=0.0.0.0` and `PORT` as provided by the platform.
