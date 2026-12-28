import PPO_MODEL from "./nightfall-stalker-ppo.json";
import { killerSight } from "../interactions";

const MAP_IDS = [
  "nightfall-overgrowth",
  "nightfall-broken-circuit",
  "nightfall-hollow-grounds",
  "nightfall-mothers-dwelling",
];

export function shufflePPOGeneratorOrder(generators) {
  const order = generators.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

function clamp(value) {
  return Math.max(-1, Math.min(1, Number(value) || 0));
}

export function buildPPOObservation(game, killer) {
  const ai = killer.ai;
  const w = game.worldW;
  const h = game.worldH;
  const stateCode = ({ wander: 0, patrol: 0.1, rl_patrol: 0.2, investigate: 0.3, search: 0.4, chase: 0.7, pickup: 0.8, carry: 1 })[ai.state] ?? 0;
  const obs = [
    killer.x / w, killer.y / h, Math.sin(killer.facing || 0), Math.cos(killer.facing || 0),
    Math.min(1, game.time / 240), Math.min(1, game.gensDone / 5),
    Math.min(1, (killer.abilityCooldown || 0) / 30), Math.min(1, (ai.chaseTime || 0) / 120),
    Math.min(1, (ai.bloodlust || 0) / 3), stateCode,
  ];
  for (const gen of (game.rlGeneratorOrder || game.generators)) {
    const intel = ai.generatorIntel?.[gen.id];
    obs.push(
      (gen.x - killer.x) / w, (gen.y - killer.y) / h,
      intel?.progress == null ? -1 : Math.max(0, Math.min(1, intel.progress / 100)),
      intel?.workingUntil >= game.time ? 1 : 0,
      gen.repaired ? 1 : 0,
    );
  }
  for (const survivor of game.survivors) {
    const visible = killerSight(game, killer, survivor);
    const status = visible ? ({ healthy: 0.1, injured: 0.35, downed: 0.65, hooked: 0.85, carried: 1, escaped: 0, sacrificed: 0 })[survivor.status] ?? 0 : 0;
    obs.push(
      visible ? (survivor.x - killer.x) / w : 0,
      visible ? (survivor.y - killer.y) / h : 0,
      status,
      visible ? 1 : 0,
      visible ? Math.min(1, Math.hypot(survivor.x - killer.x, survivor.y - killer.y) / Math.hypot(w, h)) : 0,
    );
  }
  for (const gate of game.gates) {
    const known = ai.knownGateIds?.includes(gate.id) || false;
    obs.push(known ? (gate.x - killer.x) / w : 0, known ? (gate.y - killer.y) / h : 0, known ? 1 : 0);
  }
  for (const id of MAP_IDS) obs.push(game.layout.mapId === id ? 1 : 0);
  if (obs.length !== 75) throw new Error("PPO observation contract mismatch: expected 75 values, received " + obs.length);
  return obs.map(clamp);
}

function dense(input, weights, biases) {
  return biases.map((bias, outputIndex) => {
    let value = bias;
    const row = weights[outputIndex];
    for (let i = 0; i < input.length; i++) value += row[i] * input[i];
    return value;
  });
}

export function predictPPOActionFromObservation(observation, model = PPO_MODEL) {
  if (model?.status !== "ready" || observation.length !== 75) return 0;
  const policy = model.policy;
  let hidden = dense(observation, policy.w1, policy.b1).map(Math.tanh);
  hidden = dense(hidden, policy.w2, policy.b2).map(Math.tanh);
  const logits = dense(hidden, policy.wa, policy.ba);
  let best = 0;
  for (let i = 1; i < logits.length; i++) if (logits[i] > logits[best]) best = i;
  return best;
}

export function predictPPOAction(game, killer) {
  return predictPPOActionFromObservation(buildPPOObservation(game, killer));
}
