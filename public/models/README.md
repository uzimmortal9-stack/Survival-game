# Character assets

- `survivor-male.glb`: Soldier/Vanguard animated glTF from the Three.js example assets (source character and clips: Adobe Mixamo).
- `survivor-female.glb`: Michelle animated glTF from the Three.js example assets (source character: Adobe Mixamo).

Both files are stored locally so the game remains playable without a runtime CDN. `src/game/models.js` blends the male survivor's Idle, Walk, and Run clips and retargets rotation tracks onto Maya's compatible Mixamo rig while retaining her bind-pose translations and proportions.
