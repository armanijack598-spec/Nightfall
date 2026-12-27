"""Train a Nightfall tactical Killer policy with parallel Stable-Baselines3 PPO."""
from __future__ import annotations

import argparse
from pathlib import Path

from stable_baselines3 import PPO
from stable_baselines3.common.monitor import Monitor
from stable_baselines3.common.callbacks import BaseCallback
from stable_baselines3.common.buffers import RolloutBuffer
from stable_baselines3.common.vec_env import DummyVecEnv, SubprocVecEnv

from nightfall_env import MAP_IDS, NightfallKillerEnv

ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = ROOT / "training" / "models"


class MapRewardCallback(BaseCallback):
    """Log per-map results and periodically persist resumable PPO checkpoints."""

    def __init__(self, checkpoint_path: Path, checkpoint_interval: int = 10_000):
        super().__init__(verbose=0)
        self.checkpoint_path = checkpoint_path
        self.checkpoint_interval = checkpoint_interval
        self.last_checkpoint = 0
        self.reward_totals = {map_id: 0.0 for map_id in MAP_IDS}
        self.episode_counts = {map_id: 0 for map_id in self.reward_totals}

    def _on_step(self) -> bool:
        if self.num_timesteps - self.last_checkpoint >= self.checkpoint_interval:
            self.checkpoint_path.parent.mkdir(parents=True, exist_ok=True)
            self.model.save(str(self.checkpoint_path))
            self.last_checkpoint = self.num_timesteps
            print(f"Saved resumable PPO checkpoint at {self.num_timesteps} timesteps", flush=True)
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


def make_env(rank: int):
    """Create one independent simulator and stagger its first map for balanced coverage."""
    def _init():
        return Monitor(NightfallKillerEnv(killer_type="stalker", map_offset=rank))
    return _init


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--timesteps", type=int, default=50_000)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--envs", type=int, choices=(1, 2, 4), default=4)
    args = parser.parse_args()
    MODEL_DIR.mkdir(parents=True, exist_ok=True)

    # Keep the total rollout size constant as workers change. Four independent
    # Node simulations collect more diverse experience concurrently.
    rollout_size = 2048
    n_steps = rollout_size // args.envs
    env_fns = [make_env(rank) for rank in range(args.envs)]
    env = DummyVecEnv(env_fns) if args.envs == 1 else SubprocVecEnv(env_fns, start_method="spawn")

    model_path = MODEL_DIR / "nightfall-stalker-ppo.zip"
    checkpoint_path = MODEL_DIR / "nightfall-stalker-ppo-checkpoint.zip"
    resume_path = checkpoint_path if checkpoint_path.exists() else model_path

    try:
        if args.resume and resume_path.exists():
            model = PPO.load(str(resume_path), env=env, device="cpu")
            # Older checkpoints may have been trained with one simulator and a
            # different rollout layout. Keep their learned weights, but rebuild
            # the rollout buffer for the selected worker count and current settings.
            model.n_steps = n_steps
            model.batch_size = 256
            model.n_epochs = 5
            model.rollout_buffer = RolloutBuffer(
                n_steps,
                env.observation_space,
                env.action_space,
                device=model.device,
                gamma=model.gamma,
                gae_lambda=model.gae_lambda,
                n_envs=env.num_envs,
            )
            reset_steps = False
        else:
            model = PPO(
                "MlpPolicy", env, learning_rate=3e-4, n_steps=n_steps,
                batch_size=256, n_epochs=5, gamma=0.995, gae_lambda=0.95,
                ent_coef=0.01,
                policy_kwargs={"net_arch": {"pi": [64, 64], "vf": [64, 64]}},
                tensorboard_log=str(ROOT / "training" / "logs"),
                device="cpu", verbose=1, seed=20261224,
            )
            reset_steps = True

        map_callback = MapRewardCallback(checkpoint_path)
        model.learn(
            total_timesteps=max(1, args.timesteps),
            reset_num_timesteps=reset_steps,
            progress_bar=False,
            callback=map_callback,
        )
        model.save(str(model_path))
        model.save(str(checkpoint_path))
        print("Training episodes by map:")
        for map_id, count in map_callback.episode_counts.items():
            average = map_callback.reward_totals[map_id] / count if count else 0.0
            print(f"  {map_id}: {count} episodes, mean reward {average:.3f}")
        print(f"Saved trained policy: {model_path}")
    finally:
        env.close()


if __name__ == "__main__":
    main()
