"""Train a Nightfall tactical Killer policy with Stable-Baselines3 PPO."""
from __future__ import annotations

import argparse
from pathlib import Path

from stable_baselines3 import PPO
from stable_baselines3.common.monitor import Monitor

from nightfall_env import NightfallKillerEnv

ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = ROOT / "training" / "models"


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
        model.learn(
            total_timesteps=max(1, args.timesteps),
            reset_num_timesteps=reset_steps,
            progress_bar=False,
        )
        model.save(str(model_path))
        print(f"Saved trained policy: {model_path}")
    finally:
        env.close()


if __name__ == "__main__":
    main()
