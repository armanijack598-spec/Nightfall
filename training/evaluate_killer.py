"""Compare the learned Killer policy against Nightfall's native AI on identical seeds."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from statistics import mean

from stable_baselines3 import PPO

from nightfall_env import NightfallKillerEnv

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MODEL = ROOT / "training" / "models" / "nightfall-stalker-ppo.zip"


def run_episode(env: NightfallKillerEnv, seed: int, model: PPO | None) -> dict:
    observation, info = env.reset(seed=seed)
    total_reward = 0.0
    terminated = truncated = False
    while not (terminated or truncated):
        if model is None:
            action = 0  # Native Killer AI baseline.
        else:
            action, _ = model.predict(observation, deterministic=True)
            action = int(action)
        observation, reward, terminated, truncated, info = env.step(action)
        total_reward += float(reward)
    return {
        "seed": seed,
        "map": info.get("map"),
        "time": info.get("time"),
        "hits": info.get("hits", 0),
        "downs": info.get("downs", 0),
        "hooks": info.get("hooks", 0),
        "sacrifices": info.get("sacrifices", 0),
        "escapes": info.get("escapes", 0),
        "gens_done": info.get("gensDone", 0),
        "reward": round(total_reward, 3),
        "ended": terminated,
    }


def summarize(rows: list[dict]) -> dict:
    numeric = ("time", "hits", "downs", "hooks", "sacrifices", "escapes", "gens_done", "reward")
    return {
        "episodes": len(rows),
        "averages": {key: round(mean(float(row[key] or 0) for row in rows), 3) for key in numeric},
        "completed_matches": sum(bool(row["ended"]) for row in rows),
        "maps": {name: sum(row["map"] == name for row in rows) for name in sorted({row["map"] for row in rows})},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--episodes", type=int, default=12)
    parser.add_argument("--seed-start", type=int, default=81000)
    parser.add_argument("--episode-seconds", type=int, default=240)
    parser.add_argument("--mode", choices=("both", "baseline", "policy"), default="both")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    args = parser.parse_args()
    if args.episodes < 1:
        parser.error("--episodes must be at least 1")

    model = None
    if args.mode in ("both", "policy"):
        if not args.model.is_file():
            parser.error(f"Trained model not found: {args.model}. Train one first.")
        model = PPO.load(str(args.model), device="cpu")

    report: dict[str, object] = {
        "seed_start": args.seed_start,
        "episode_seconds": args.episode_seconds,
        "episodes_per_mode": args.episodes,
    }
    if args.mode in ("both", "baseline"):
        env = NightfallKillerEnv(episode_seconds=args.episode_seconds)
        try:
            rows = [run_episode(env, args.seed_start + i, None) for i in range(args.episodes)]
            report["native_ai"] = {"summary": summarize(rows), "episodes": rows}
        finally:
            env.close()
    if args.mode in ("both", "policy"):
        env = NightfallKillerEnv(episode_seconds=args.episode_seconds)
        try:
            rows = [run_episode(env, args.seed_start + i, model) for i in range(args.episodes)]
            report["ppo_policy"] = {"summary": summarize(rows), "episodes": rows}
        finally:
            env.close()
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
