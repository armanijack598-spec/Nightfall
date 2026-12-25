"""Train a Nightfall tactical Killer policy with Stable-Baselines3 PPO."""
from __future__ import annotations

import argparse
from pathlib import Path

from stable_baselines3 import PPO
from stable_baselines3.common.monitor import Monitor
from stable_baselines3.common.callbacks import BaseCallback

from nightfall_env import NightfallKillerEnv

ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = ROOT / "training" / "models"


class MapRewardCallback(BaseCallback):
    """Log cumulative episode reward and episode count separately for each map."""

    def __init__(self):
        super().__init__(verbose=0)
        self.reward_totals = {map_id: 0.0 for map_id in NightfallKillerEnv.__module__ and __import__("nightfall_env").MAP_IDS}
        self.episode_counts = {map_id: 0 for map_id in self.reward_totals}

    def _on_step(self) -> bool:
        for info in self.locals.get("infos", []):
            episode = info.get("episode")
            map_id = info.get("mapId")
            if episode is None or map_id not in self.reward_totals:
                continue
            self.reward_totals[map_id] += float(episode["r"])
            self.episode_counts[map_id] += 1
            count = self.episode_counts[map_id]
            self.logger.record(f"maps/{map_id}/episodes", count)
            self.logger.record(
                f"maps/{map_id}/mean_episode_reward",
                self.reward_totals[map_id] / count,
            )
        return True


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--timesteps", type=int, default=100_000)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    env = Monitor(NightfallKillerEnv(killer_type="stalker"))
    model_path = MODEL_DIR / "nightfall-stalker-ppo.zip"

    if args.resume and model_path.exists():
        model = PPO.load(str(model_path), env=env, device="cpu")
        reset_steps = False
    else:
        model = PPO(
            "MlpPolicy", env, learning_rate=3e-4, n_steps=1024,
            batch_size=128, n_epochs=10, gamma=0.995, gae_lambda=0.95,
            ent_coef=0.01,
            policy_kwargs={"net_arch": {"pi": [64, 64], "vf": [64, 64]}},
            tensorboard_log=str(ROOT / "training" / "logs"),
            device="cpu", verbose=1, seed=20261224,
        )
        reset_steps = True

    try:
        map_callback = MapRewardCallback()
        model.learn(
            total_timesteps=max(1, args.timesteps),
            reset_num_timesteps=reset_steps,
            progress_bar=False,
            callback=map_callback,
        )
        model.save(str(model_path))
        print("Training episodes by map:")
        for map_id, count in map_callback.episode_counts.items():
            average = map_callback.reward_totals[map_id] / count if count else 0.0
            print(f"  {map_id}: {count} episodes, mean reward {average:.3f}")
        print(f"Saved trained policy: {model_path}")
    finally:
        env.close()


if __name__ == "__main__":
    main()
