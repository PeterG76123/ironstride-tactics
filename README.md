# IRONSTRIDE TACTICS

A turn-based, hex-board giant-mech strategy game for phones and desktop browsers, set in the IRONSTRIDE universe (Veyra, the Cinder Host vs. the Argent Court). Classic-depth tabletop rules (per-location armor and structure, heat, critical hits, piloting rolls, physical attacks), a 3D neon battlefield, a computer opponent, a short linked campaign and quick skirmishes.

All game names, factions, story and rules text are original.

## Run it

```
npm install
npm run dev     # http://localhost:5174 (reachable from your phone on the same Wi-Fi)
npm run build   # static build in dist/
npm run sim     # headless AI-vs-AI battles to sanity-check the rules engine
npm run check   # mech design tonnage/armor report
```

Pushing to `main` deploys to GitHub Pages (`.github/workflows/pages.yml`).

## Modes

- **Career**: start with 210,000 credits and buy one light mech. Take contracts (easy / standard / hard, plus story contracts from your faction), get paid, repair, claim salvage, buy mechs and hire pilots (`src/career.js`, `src/ui/careerui.js`). Owning 4 mechs at once permanently unlocks Free Battle and Local Multiplayer. `npm run` `node tools/career-sim.mjs` plays careers headlessly to sanity-check the economy.
- **Free Battle**: any 4 mechs, any map, vs. the computer (unlocked through Career).
- **Training**: optional guided tutorial, offered at the start of a career (pays 25,000 cr once).

## Local multiplayer (no internet)

Two phones on the same Wi-Fi, or one phone's hotspot. One taps **Local Multiplayer → Host**, the other **Join**, and they scan each other's QR codes (a copy/paste code works too). The link is a direct WebRTC data channel with no servers: the QR code carries a compressed offer/answer (`src/net/net.js`). Both phones run the same deterministic engine and exchange only actions, with per-action checksums and automatic full-state resync if they ever disagree. After one online visit, a service worker (`dist/sw.js`, generated at build) caches the whole game so it runs offline.

## Layout

- `src/engine/`: pure, JSON-serializable rules engine (hex math, movement, line of sight, to-hit, damage, heat, AI). No DOM, so it can drive future network multiplayer.
- `src/render/`: Three.js board, mechs, effects and camera.
- `src/ui/`: HUD and menus. `src/battle.js` connects the engine, the renderer and the input.
- `public/assets/`: third-party assets (see below).

## Third-party assets

| Asset | Author | License |
|---|---|---|
| Animated Mech Pack (4 animated mechs) | Quaternius | CC0 |
| Animated mechs from the Ultimate Space Kit (4 models) | Quaternius | CC0 |
| Hexagon Kit, Nature Kit, Particle Pack, Crosshair Pack, Interface Sounds, Music Jingles, Casino Audio (dice) | Kenney | CC0 |
| Kloppenheim 02 (Pure Sky) | Poly Haven | CC0 |
| "kurt" space skybox | Calinou | CC0 |
| Sci-Fi Pack Vol 1 (energy shots, plasma, charge, boost, power-up/down) | JC Sounds | CC-BY 4.0 (opengameart.org/content/jc-sounds-sci-fi-pack-vol-1) |
| "Tesla coil powered death ray", "Big low frequency explosion boom" | Hansjörg Malthaner (Varkalandar) | CC-BY 4.0 |
| Chaingun shots, 4 projectile launches, 2 high quality explosions | Michel Baradari (apollo-music.de) | CC-BY 3.0 |
| 3 Background Crash Explosion Bangs | Copyright 2012 Iwan "qubodup" Gabovitch (qubodup.net) | CC-BY 3.0 |
| Robotic mechanic step sounds | Lee Barkovich (submitted by qubodup) | CC-BY 3.0 |
| Doomsday Laser Cannon (TAD), Laser weapon burst fire (celestialghost8), Electricity Game Sound Pack (faxcorp), 25 bang SFX + 75 breaking/falling/hit SFX (rubberduck), Naval Battle Sounds / Rocket launch / Impact / Metal Clang (qubodup), Mechanical Explosion (Spring Spring), Machine shutting down (Cough-E), Boost (EZduzziteh) | various (OpenGameArt) | CC0 |
| Blowtorch, evacuation alarm, falling steel bars | Joseph Sardin (BigSoundBank) | CC0 |
| Title and menu theme "Iron Clash" | IRONSTRIDE TACTICS | own track |
| "Friendly Talk On a Robotic Battlefield" | illin (OpenGameArt) | CC0 |
| "Midnight Drive" | congusbongus (OpenGameArt) | CC0 |
| qrcode (npm) / jsQR (npm) | Ryan Day / Cosmo Wolfe | MIT / Apache-2.0 |
| Orbitron, Rajdhani fonts | Matt McInerney; Indian Type Foundry | SIL OFL 1.1 (see `public/assets/fonts/`) |

CC-BY 3.0: https://creativecommons.org/licenses/by/3.0/ · CC-BY 4.0: https://creativecommons.org/licenses/by/4.0/. Asset files were recolored, resized, trimmed, re-levelled or converted (FBX to GLB, audio to mono WAV) for the web.
