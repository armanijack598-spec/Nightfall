"""Measure real Nightfall simulator throughput at several worker counts."""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from statistics import median

import numpy as np
from stable_baselines3.common.vec_env import DummyVecEnv, SubprocVecEnv

from nightfall_env import NightfallKillerEnv

ROOT = Path(__file__).resolve().parents[1]


def make_env(rank: int):
    def _init():
        return NightfallKillerEnv(killer_type="stalker", map_offset=rank)
    return _init


def percentile(values: list[float], fraction: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    return float(ordered[min(len(ordered) - 1, round((len(ordered) - 1) * fraction))])


def benchmark(workers: int, steps: int, warmup: int) -> dict:
    factories = [make_env(rank) for rank in range(workers)]
    env = DummyVecEnv(factories) if workers == 1 else SubprocVecEnv(factories, start_method="spawn")
    update_ms: list[float] = []
    snapshot_ms: list[float] = []
    try:
        env.reset()
        actions = np.zeros(workers, dtype=np.int64)
        for _ in range(warmup):
            _, _, _, _ = env.step(actions)
        started = time.perf_counter()
        for _ in range(steps):
            _, _, _, infos = env.step(actions)
            for info in infos:
                timings = info.get("stepTimingsMs") or {}
                if "updateLoopMs" in timings:
                    update_ms.append(float(timings["updateLoopMs"]))
                if "snapshotMs" in timings:
                    snapshot_ms.append(float(timings["snapshotMs"]))
        elapsed = time.perf_counter() - started
        transitions = workers * steps
        return {
            "workers": workers,
            "steps_per_worker": steps,
            "transitions": transitions,
            "wall_seconds": round(elapsed, 3),
            "transitions_per_second": round(transitions / max(elapsed, 1e-9), 2),
            "simulated_seconds_per_wall_second": round(transitions * 3 / max(elapsed, 1e-9), 2),
            "node_update_loop_ms": {
                "median": round(median(update_ms), 3) if update_ms else None,
                "p95": round(percentile(update_ms, 0.95), 3) if update_ms else None,
            },
            "node_observation_snapshot_ms": {
                "median": round(median(snapshot_ms), 3) if snapshot_ms else None,
                "p95": round(percentile(snapshot_ms, 0.95), 3) if snapshot_ms else None,
            },
        }
    finally:
        env.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", default="1,2,4,8", help="Comma-separated worker counts to compare")
    parser.add_argument("--steps", type=int, default=16, help="Timed vector steps per worker configuration")
    parser.add_argument("--warmup", type=int, default=2, help="Untimed vector steps before each measurement")
    args = parser.parse_args()
    workers = [int(value) for value in args.workers.split(",")]
    if not workers or any(value not in (1, 2, 4, 8) for value in workers):
        parser.error("--workers must contain values from 1,2,4,8")
    if args.steps < 1 or args.warmup < 0:
        parser.error("--steps must be positive and --warmup cannot be negative")

    results = []
    for count in workers:
        print(f"Benchmarking {count} worker(s)...", flush=True)
        results.append(benchmark(count, args.steps, args.warmup))
    best = max(results, key=lambda row: row["transitions_per_second"])
    report = {
        "benchmark": "nightfall-simulator-throughput",
        "steps_per_worker": args.steps,
        "warmup_steps": args.warmup,
        "results": results,
        "fastest_worker_count": best["workers"],
        "fastest_transitions_per_second": best["transitions_per_second"],
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
