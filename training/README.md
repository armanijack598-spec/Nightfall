# Nightfall Killer RL experiment

This is an **offline, free-to-run PPO experiment** using Stable-Baselines3. It runs Nightfall's actual JavaScript game simulation headlessly through a JSON-lines bridge; it does not approximate the maps with a separate Python game.

## First experiment

- Killer: **The Stalker**.
- Observations include Killer state, visible Survivor information, generator intel, gate discovery, and map identity for all four authored maps.
- Actions: use normal AI behavior, or select one of seven generator slots as the patrol objective.
- Existing chase, pickup, carry, search, ability, attack, collision, and A* movement behavior stays in the normal Killer AI. The learned policy only chooses generator pressure when the Killer is not in an active chase/search/carry state.
- Rewards reflect hits, downs, hooks, sacrifices, generator completion/progress, escapes, generator kicks, and match outcomes. Generator regression earns positive reward, elapsed time has a small cost, killer match wins receive a terminal bonus, and time-limit outcomes receive a penalty.
- The seven generator action slots are shuffled deterministically per episode, with observation slots using the same mapping. This prevents PPO from relying on a fixed generator index and encourages decisions based on the observed generator state.\n- Training can run 1, 2, or 4 independent headless Nightfall simulations in parallel. A separate benchmark compares 1, 2, 4, and 8 workers without changing the production training default. The bridge reports JavaScript update-loop and observation-snapshot timings, while the benchmark reports total transitions per second and simulated seconds per wall-clock second. Worker map schedules are staggered to keep all four maps represented throughout collection. The total PPO rollout remains 2,048 transitions, regardless of worker count.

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
python training/train_killer.py --timesteps 50000 --envs 4
```

Resume training:

```bash
python training/train_killer.py --resume --timesteps 50000 --envs 4
```

The model is saved locally to `training/models/nightfall-stalker-ppo.zip`; TensorBoard logs go to `training/logs`. Generated model files are intentionally not committed. PPO uses CPU by default, so no GPU or paid service is required. Runtime depends on your computer and simulation throughput. The GitHub Actions workflow defaults to 75,000 additional steps and four parallel simulations. PPO uses five optimization epochs over larger minibatches to reduce optimizer overhead while retaining the same total rollout size. This is intended to improve sample diversity and wall-clock throughput; benchmark the run before assuming a particular speedup. It saves a resumable checkpoint every 10,000 steps and uploads the checkpoint even if the run is cancelled. To continue a previous hosted run, dispatch the workflow again and enter that run's ID in `resume_run_id`; choose 75,000 additional steps for the follow-up training cycle. RL training uses a 15 Hz AI decision interval to reduce pathfinding cost; normal matches retain the standard 30 Hz AI decision interval.

## Benchmark throughput before changing worker defaults\n\nRun the **Benchmark Nightfall RL Training Speed** GitHub Actions workflow. It measures 1, 2, 4, and 8 workers sequentially, includes warm-up steps, and reports transitions/second plus median and p95 JavaScript update-loop and observation-snapshot time. Use the fastest measured configuration on the same runner; do not assume more workers are faster.\n\n```bash\npython training/benchmark_training.py --workers 1,2,4,8 --steps 16\n```\n\n## Evaluate before integrating

After training a model, compare it with the native Killer AI on the same deterministic episode seeds:

```bash
python training/evaluate_killer.py --episodes 64 --mode both
```

The report includes per-episode map/outcome data, terminal survivor states, winner/timeout counts, remaining survivors, gate state, and PPO action-selection counts, alongside averages for hits, downs, hooks, sacrifices, escapes, generator completions, and reward. It runs the native baseline and PPO policy in separate fresh simulations using matching seeds. Use at least 64 episodes per policy (16 per map) before drawing conclusions; a small run is only a smoke comparison, not proof that the policy is better.

You can run only one side with `--mode baseline` or `--mode policy`, and change the matched seed range with `--seed-start`.

## Integration boundary

Training is separate from normal gameplay and never runs during a match. The RL action hook is enabled only when `config.rlTraining` is true. The trained model is **not automatically loaded into the deployed game**. First compare it against the normal AI on all four maps and multiple seeds; only then should a compact inference export be connected to live Killer AI.
