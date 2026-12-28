"""Export a trained Stable-Baselines3 PPO MLP policy for browser inference."""
from __future__ import annotations

import argparse
import io
import json
import zipfile
from pathlib import Path

import torch

KEYS = {
    "w1": "mlp_extractor.policy_net.0.weight",
    "b1": "mlp_extractor.policy_net.0.bias",
    "w2": "mlp_extractor.policy_net.2.weight",
    "b2": "mlp_extractor.policy_net.2.bias",
    "wa": "action_net.weight",
    "ba": "action_net.bias",
}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    with zipfile.ZipFile(args.model) as archive:
        state = torch.load(io.BytesIO(archive.read("policy.pth")), map_location="cpu", weights_only=True)
    policy = {}
    for output_key, source_key in KEYS.items():
        if source_key not in state:
            raise RuntimeError(f"Trained PPO artifact is missing {source_key}")
        policy[output_key] = state[source_key].detach().cpu().tolist()

    if len(policy["w1"]) != 64 or len(policy["w1"][0]) != 75:
        raise RuntimeError("PPO policy does not match the live 75-input observation contract.")
    if len(policy["w2"]) != 64 or len(policy["w2"][0]) != 64 or len(policy["wa"]) != 8:
        raise RuntimeError("PPO policy architecture does not match the live 64x64, eight-action contract.")

    payload = {
        "status": "ready",
        "format": "nightfall-ppo-mlp-v1",
        "observationSize": 75,
        "actionCount": 8,
        "hiddenActivation": "tanh",
        "policy": policy,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Exported live PPO policy to {args.output} ({args.output.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
