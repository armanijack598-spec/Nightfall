"""Compare native Killer AI and PPO on identical seeds across every authored map."""
from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path
from statistics import mean

from stable_baselines3 import PPO

from nightfall_env import MAP_IDS, NightfallKillerEnv

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MODEL = ROOT / "training" / "models" / "nightfall-stalker-ppo.zip"
METRICS = ("time", "hits", "downs", "hooks", "sacrifices", "escapes", "gens_done", "reward", "survivors_remaining", "self_unhook_attempts", "self_unhook_successes", "self_unhook_failures")


def run_episode(env: NightfallKillerEnv, seed: int, map_id: str, model: PPO | None) -> dict:
    observation, info = env.reset(seed=seed, options={"map_id": map_id})
    if info.get("mapId") != map_id:
        raise RuntimeError(f"Map mismatch for seed {seed}: expected {map_id}, got {info.get('mapId')}")
    total_reward = 0.0
    terminated = truncated = False
    action_counts: Counter[str] = Counter()
    reward_components: Counter[str] = Counter()
    while not (terminated or truncated):
        if model is None:
            action = 0
        else:
            action, _ = model.predict(observation, deterministic=True)
            action = int(action)
        action_counts[str(action)] += 1
        observation, reward, terminated, truncated, info = env.step(action)
        total_reward += float(reward)
        reward_components.update(info.get("rewardBreakdown") or {})
    return {
        "seed": seed,
        "map_id": map_id,
        "map": info.get("map"),
        "time": info.get("time"),
        "hits": info.get("hits", 0),
        "downs": info.get("downs", 0),
        "hooks": info.get("hooks", 0),
        "sacrifices": info.get("sacrifices", 0),
        "escapes": info.get("escapes", 0),
        "self_unhook_attempts": info.get("selfUnhookAttempts", 0),
        "self_unhook_successes": info.get("selfUnhookSuccesses", 0),
        "self_unhook_failures": info.get("selfUnhookFailures", 0),
        "gens_done": info.get("gensDone", 0),
        "reward": round(total_reward, 3),
        "ended": bool(terminated),
        "end_type": "match_end" if terminated else "time_limit",
        "winner": info.get("winner"),
        "outcome": info.get("outcome"),
        "survivor_statuses": info.get("survivorStatuses", {}),
        "survivors_remaining": info.get("survivorsRemaining", 0),
        "gates_open": info.get("gatesOpen", 0),
        "action_counts": dict(action_counts),
        "reward_components": {key: round(value, 3) for key, value in reward_components.items()},
    }


def summarize(rows: list[dict]) -> dict:
    return {
        "episodes": len(rows),
        "averages": {key: round(mean(float(row[key] or 0) for row in rows), 3) for key in METRICS},
        "completed_matches": sum(bool(row["ended"]) for row in rows),
        "time_limit_matches": sum(row["end_type"] == "time_limit" for row in rows),
        "self_unhook_totals": {
            "attempts": sum(row["self_unhook_attempts"] for row in rows),
            "successes": sum(row["self_unhook_successes"] for row in rows),
            "failures": sum(row["self_unhook_failures"] for row in rows),
        },
        "winner_counts": dict(Counter(row["winner"] or "time_limit" for row in rows)),
        "survivor_status_totals": dict(sum((Counter(row["survivor_statuses"]) for row in rows), Counter())),
        "action_counts": dict(sum((Counter(row["action_counts"]) for row in rows), Counter())),
        "maps": {
            map_id: {
                "episodes": sum(row["map_id"] == map_id for row in rows),
                "map_name": next((row["map"] for row in rows if row["map_id"] == map_id), None),
                "completed_matches": sum(bool(row["ended"]) for row in rows if row["map_id"] == map_id),
                "time_limit_matches": sum(row["end_type"] == "time_limit" for row in rows if row["map_id"] == map_id),
                "averages": {
                    key: round(mean(float(row[key] or 0) for row in rows if row["map_id"] == map_id), 3)
                    for key in METRICS
                },
                "action_counts": dict(sum((Counter(row["action_counts"]) for row in rows if row["map_id"] == map_id), Counter())),
                "winner_counts": dict(Counter(row["winner"] or "time_limit" for row in rows if row["map_id"] == map_id)),
            }
            for map_id in MAP_IDS
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--episodes", type=int, default=16, help="Total episodes per AI; must divide evenly across all authored maps.")
    parser.add_argument("--seed-start", type=int, default=81000)
    parser.add_argument("--episode-seconds", type=int, default=240)
    parser.add_argument("--mode", choices=("both", "baseline", "policy"), default="both")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    args = parser.parse_args()
    if args.episodes < len(MAP_IDS) or args.episodes % len(MAP_IDS) != 0:
        parser.error(f"--episodes must be at least {len(MAP_IDS)} and divisible by {len(MAP_IDS)} for equal map coverage.")

    model = None
    if args.mode in ("both", "policy"):
        if not args.model.is_file():
            parser.error(f"Trained model not found: {args.model}. Train one first.")
        model = PPO.load(str(args.model), device="cpu")

    cases = [(args.seed_start + i, MAP_IDS[i % len(MAP_IDS)]) for i in range(args.episodes)]
    report: dict[str, object] = {
        "seed_start": args.seed_start,
        "episode_seconds": args.episode_seconds,
        "episodes_per_mode": args.episodes,
        "map_ids": list(MAP_IDS),
        "episodes_per_map": args.episodes // len(MAP_IDS),
        "matched_cases": [{"seed": seed, "map_id": map_id} for seed, map_id in cases],
    }
    if args.mode in ("both", "baseline"):
        env = NightfallKillerEnv(episode_seconds=args.episode_seconds)
        try:
            rows = [run_episode(env, seed, map_id, None) for seed, map_id in cases]
            report["native_ai"] = {"summary": summarize(rows), "episodes": rows}
        finally:
            env.close()
    if args.mode in ("both", "policy"):
        env = NightfallKillerEnv(episode_seconds=args.episode_seconds)
        try:
            rows = [run_episode(env, seed, map_id, model) for seed, map_id in cases]
            report["ppo_policy"] = {"summary": summarize(rows), "episodes": rows}
        finally:
            env.close()
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
