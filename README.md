# AFTERLIGHT

A playable third-person 3D survival game set in a stylized zombie apocalypse. Explore Ashwood County with Maya, gather and mine resources, hunt wildlife, craft defenses, survive the night, and build a radio beacon before extraction.

![WebGL](https://img.shields.io/badge/WebGL-Three.js-111?logo=three.js) ![Build](https://img.shields.io/badge/build-Vite-646CFF?logo=vite) ![Tests](https://img.shields.io/badge/tests-Vitest-6E9F18?logo=vitest)

## Play

```bash
npm install
npm run dev
```

Open the URL printed by Vite. A WebGL 2-capable desktop browser is recommended.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` | Move |
| Mouse | Orbit camera |
| Left click | Swing / fire |
| `Shift` | Sprint |
| `1` / `2` | Axe / rifle |
| `3` / `4` | Eat / bandage |
| `E` | Search, drink, revive |
| `C` | Crafting panel |
| `Esc` | Pause |
| Mouse wheel | Camera distance |

Touch controls are included for mobile and tablet browsers.

## What is included

- **Custom Afterlight runtime** — deterministic fixed-step simulation, ordered systems, event bus, input abstraction, object lifecycle, and an independent game-state layer on top of Three.js.
- **Animated survivors** — a rigged player with blended idle/walk/run clips and Maya using a custom rotation-only animation retargeting pipeline that preserves her proportions.
- **Companion AI** — Maya follows, fights, comments on story events, can be injured, and can be revived.
- **Living procedural world** — deterministic terrain, day/night lighting, stars, volumetric-style fog, roads, derelict houses, a gas station, watchtower, water tower, abandoned vehicles, camps, forests, wildlife, and salvage.
- **Survival loop** — health, hunger, thirst, stamina, sprinting, healing, food, water, scavenging, mining, hunting, melee combat, rifle combat, and escalating night hordes.
- **Craft/build system** — bandages, ammunition, campfires, spike barricades, a reinforced axe, and the final emergency beacon.
- **Campaign arc** — six connected objectives leading from first resources through an until-dawn extraction holdout.
- **Game feel** — procedural sound effects, particles, tracers, hit markers, camera shake, damage feedback, objective toasts, dialogue, minimap, compass, and a complete responsive HUD.

## Architecture

```text
src/
├── engine/
│   ├── AfterlightEngine.js   # renderer, fixed timestep, systems, input, events
│   └── math.js               # deterministic noise, terrain and interpolation
├── game/
│   ├── SurvivalGame.js       # gameplay state and systems
│   ├── World.js              # procedural terrain and world generation
│   ├── models.js             # character loading/retargeting and model factory
│   ├── data.js               # recipes, quests and economy
│   └── data.test.js          # economy/world utility tests
├── main.js
└── style.css
```

Three.js is used as the low-level WebGL rendering layer. The simulation loop, input system, world generation, AI, combat, survival state, economy, objectives, build placement, effects, and UI synchronization are purpose-built for this game.

## Verification

```bash
npm test
npm run build
```

## 3D asset credits

The local, offline-ready survivor files are based on the animated **Soldier** and **Michelle** glTF demonstration assets distributed in the [Three.js examples repository](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf); the source characters/animations are credited there to Adobe Mixamo. The environment, infected, wildlife, tools, props, and buildables are original runtime-generated low-poly geometry included in this repository. Three.js itself is MIT licensed.
