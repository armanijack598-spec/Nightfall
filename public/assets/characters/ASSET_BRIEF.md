# Nightfall character asset handoff

## Visual target
Original, grounded survival-horror characters: realistic human proportions, detailed but readable silhouettes, weathered clothing, restrained color, believable skin/hair materials, and no resemblance to identifiable Dead by Daylight characters or other copyrighted designs.

## Deliverables
Provide two original, game-ready GLB files:
- `survivor.glb`
- `killer.glb`

Each GLB should contain its character mesh, materials, a humanoid skeleton, and animation clips. Keep the character facing local -Z, feet on the ground at the origin, and the unscaled character approximately 1.8 m tall. Use one shared humanoid bone naming convention across both files where practical. Apply transforms, use PBR materials, pack textures, and keep texture sizes appropriate for a browser game (normally 1K–2K).

## Animation clip names
Use these names (or names containing these keywords; the runtime matches case-insensitively):
- `idle`, `walk`, `run`
- `attack`, `stun`, `downed`, `carried`, `hooked`
- `repair`, `heal`, `rescue`, `vault`, `locker`
- `pickup`, `hook_action`, `kick`, `break`, `search`, `trap`

Clips should be in-place (no root translation), loop idle/walk/run and sustained interactions, and be one-shot for attacks, vaults, pickups, hooks, kicks, breaks, and searches. Keep the survivor and killer rigs compatible enough for shared movement clips where possible.

## Integration
Put the finished files in `public/assets/characters/`. The renderer loads them automatically and keeps the current procedural character as a fallback if a file is missing or fails to load. Do not commit placeholder or copyrighted assets.
