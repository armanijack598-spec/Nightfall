"""Gymnasium adapter for Nightfall's real JavaScript game simulation."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import gymnasium as gym
import numpy as np
from gymnasium import spaces

ROOT = Path(__file__).resolve().parents[1]
BRIDGE = ROOT / "scripts" / "rl-training-bridge.mjs"
OBSERVATION_SIZE = 75
MAP_IDS = (
    "nightfall-overgrowth",
    "nightfall-broken-circuit",
    "nightfall-hollow-grounds",
    "nightfall-mothers-dwelling",
)


class NightfallKillerEnv(gym.Env):
    """Train strategic generator selection while native Killer AI handles chases."""

    metadata = {"render_modes": []}

    def __init__(self, killer_type: str = "stalker", episode_seconds: int = 240, map_offset: int = 0):
        super().__init__()
        if killer_type != "stalker":
            raise ValueError("The first training baseline is The Stalker; expand after validation.")
        self.killer_type = killer_type
        self.episode_seconds = int(episode_seconds)
        self.action_space = spaces.Discrete(8)
        self.observation_space = spaces.Box(-1.0, 1.0, shape=(OBSERVATION_SIZE,), dtype=np.float32)
        self.process: subprocess.Popen[str] | None = None
        self.training_episode_index = int(map_offset) % len(MAP_IDS)

    def _start_bridge(self) -> None:
        if self.process and self.process.poll() is None:
            return
        self.process = subprocess.Popen(
            ["node", str(BRIDGE)], cwd=ROOT, stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=None, text=True, bufsize=1,
        )

    def _request(self, payload: dict[str, Any]) -> dict[str, Any]:
        self._start_bridge()
        assert self.process and self.process.stdin and self.process.stdout
        self.process.stdin.write(json.dumps(payload) + "\n")
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise RuntimeError("Nightfall simulation bridge exited without a response.")
        result = json.loads(line)
        if "error" in result:
            raise RuntimeError("Nightfall simulation error: " + result["error"])
        return result

    def reset(self, *, seed: int | None = None, options: dict | None = None):
        super().reset(seed=seed)
        chosen_seed = int(seed if seed is not None else self.np_random.integers(1, 2**31 - 1))
        options = options or {}
        map_id = options.get("map_id")
        if map_id is None:
            # Deterministic round-robin sampling guarantees equal map exposure
            # over every complete block of four training episodes.
            map_id = MAP_IDS[self.training_episode_index % len(MAP_IDS)]
            self.training_episode_index += 1
        if map_id not in MAP_IDS:
            raise ValueError(f"Unknown Nightfall map_id: {map_id}")
        result = self._request({
            "type": "reset", "seed": chosen_seed, "mapId": map_id,
            "killerType": self.killer_type, "episodeSeconds": self.episode_seconds,
        })
        info = result.get("info", {})
        if info.get("mapId") != map_id:
            raise RuntimeError(f"Requested map {map_id}, but simulation loaded {info.get('mapId')}.")
        return np.asarray(result["observation"], dtype=np.float32), info

    def step(self, action: int):
        result = self._request({"type": "step", "action": int(action)})
        return (
            np.asarray(result["observation"], dtype=np.float32),
            float(result["reward"]), bool(result["terminated"]),
            bool(result["truncated"]), result.get("info", {}),
        )

    def close(self):
        if self.process and self.process.poll() is None:
            try:
                self.process.stdin.write(json.dumps({"type": "shutdown"}) + "\n")
                self.process.stdin.flush()
                self.process.wait(timeout=5)
            except Exception:
                self.process.terminate()
        self.process = None
