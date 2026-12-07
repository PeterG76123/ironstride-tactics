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

## Layout

- `src/engine/`: pure, JSON-serializable rules engine (hex math, movement, line of sight, to-hit, damage, heat, AI). No DOM, so it can drive future network multiplayer.
- `src/render/`: Three.js board, mechs, effects and camera.
- `src/ui/`: HUD and menus. `src/battle.js` connects the engine, the renderer and the input.
- `public/assets/`: third-party assets (see below).

## Third-party assets

| Asset | Author | License |
|---|---|---|
| Animated Mech Pack (4 animated mechs) | Quaternius | CC0 |
| "Sentinel Mech" (poly.pizza/m/aGSpAN8ONud) | Tekano Bob | CC-BY 3.0 |
| "Basic Mech" (poly.pizza/m/6DWG0Xex7td) | Mike Rezl | CC-BY 3.0 |
| "Mech concept" (poly.pizza/m/51h2ELk0o6n) | Raul Yo | CC-BY 3.0 |
| "Mech Assault Walker" (poly.pizza/m/6s3_n8xzzvo) | Alimayo Arango | CC-BY 3.0 |
| Hexagon Kit, Nature Kit, Particle Pack, Crosshair Pack, Sci-Fi Sounds, Interface Sounds, Music Jingles | Kenney | CC0 |
| Kloppenheim 02 (Pure Sky) | Poly Haven | CC0 |
| "kurt" space skybox | Calinou | CC0 |
| "Mech Stomp / Step Sound" | hc (OpenGameArt) | CC0 |
| "Friendly Talk On a Robotic Battlefield" | illin (OpenGameArt) | CC0 |
| "Midnight Drive" | congusbongus (OpenGameArt) | CC0 |
| Orbitron, Rajdhani fonts | Matt McInerney; Indian Type Foundry | SIL OFL 1.1 (see `public/assets/fonts/`) |

CC-BY 3.0: https://creativecommons.org/licenses/by/3.0/. Asset files were recolored, resized or converted (FBX to GLB) for the web.
