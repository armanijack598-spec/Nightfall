# Nightfall Killer RL experiment

This is an **offline, free-to-run PPO experiment** using Stable-Baselines3. It runs Nightfall's actual JavaScript game simulation headlessly through a JSON-lines bridge; it does not approximate the maps with a separate Python game.

## First experiment

- Killer: **The Stalker**.
- Observations include Killer state, visible Survivor information, generator intel, gate discovery, and map identity for all three authored maps.
- Actions: use normal AI behavior, or select one of seven generator slots as the patrol objective.
- Existing chase, pickup, carry, search, ability, attack, collision, and A* movement behavior stays in the normal Killer AI. The learned policy only chooses generator pressure when the Killer is not in an active chase/search/carry state.
- Rewards reflect hits, downs, hooks, sacrifices, generator completion/progress, escapes, and generator kicks.

This is intentionally a narrow first experiment. It does **not** claim to learn chase mind-games, pallet decisions, or ability timing. Those are later action layers after this patrol policy is evaluated.

## Run locally

Requirements: Node.js 20+, Python 3.10+, and npm.

```bash
npm install
python -m venv .venv
# Windows:
.venv\\Scripts\\activate
# macOS/Linux:
source .venv/bin/activate
python -m pip install -r training/requirements.txt
python training/train_killer.py --timesteps 100000
```

Resume training:

```bash
python training/train_killer.py --resume --timesteps 100000
```

The model is saved locally to `training/models/nightfall-stalker-ppo.zip`; TensorBoard logs go to `training/logs`. Generated model files are intentionally not committed. PPO uses CPU by default, so no GPU or paid service is required. Runtime depends on your computer and simulation throughput.

## Integration boundary

Training is separate from normal gameplay and never runs during a match. The RL action hook is enabled only when `config.rlTraining` is true. The trained model is **not automatically loaded into the deployed game**. First compare it against the normal AI on all three maps and multiple seeds; only then should a compact inference export be connected to live Killer AI.
