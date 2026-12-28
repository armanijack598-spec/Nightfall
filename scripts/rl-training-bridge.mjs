// JSON-lines bridge: PPO controls a real headless Nightfall match.
import { createServer } from "vite";
import { createInterface } from "node:readline";
import { performance } from "node:perf_hooks";

if (!globalThis.navigator) {
  Object.defineProperty(globalThis, "navigator", {
    value: { userAgent: "Nightfall-RL-Training" },
    configurable: true,
  });
}

const vite = await createServer({
  configFile: "./vite.config.js",
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
const [{ Game }, interactions, authoredMaps] = await Promise.all([
  vite.ssrLoadModule("/src/game/Game.js"),
  vite.ssrLoadModule("/src/game/interactions.js"),
  vite.ssrLoadModule("/src/game/authoredMaps.js"),
]);
const { killerSight } = interactions;
const { createArenaLayout } = authoredMaps;
const audio = new Proxy({}, { get: (_target, key) => key === "ctx" ? null : () => {} });
const input = {
  aimDirection: null,
  runToggled: false,
  isHeld: () => false,
  consumePressed: () => false,
  getMove: () => ({ x: 0, y: 0 }),
  endFrame: () => {},
  attach: () => {},
  detach: () => {},
};
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
let game = null;
let episodeSeconds = 240;
let previous = null;
let lastRewardBreakdown = null;
let lastStepTimingsMs = null;

function seedRandom(seed) {
  let state = (Number(seed) >>> 0) || 1;
  Math.random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function countEscapes() {
  return game.survivors.filter((s) => s.status === "escaped").length;
}

function snapshot() {
  const k = game.killer;
  const ai = k.ai;
  const w = game.worldW;
  const h = game.worldH;
  const stateCode = ({ wander: 0, patrol: 0.1, rl_patrol: 0.2, investigate: 0.3, search: 0.4, chase: 0.7, pickup: 0.8, carry: 1 })[ai.state] ?? 0;
  const obs = [
    k.x / w, k.y / h, Math.sin(k.facing || 0), Math.cos(k.facing || 0),
    Math.min(1, game.time / episodeSeconds), Math.min(1, game.gensDone / 5),
    Math.min(1, (k.abilityCooldown || 0) / 30), Math.min(1, (ai.chaseTime || 0) / 120),
    Math.min(1, (ai.bloodlust || 0) / 3), stateCode,
  ];
  for (const gen of (game.rlGeneratorOrder || game.generators)) {
    const intel = ai.generatorIntel?.[gen.id];
    obs.push(
      (gen.x - k.x) / w, (gen.y - k.y) / h,
      intel?.progress == null ? -1 : Math.max(0, Math.min(1, intel.progress / 100)),
      intel?.workingUntil >= game.time ? 1 : 0,
      gen.repaired ? 1 : 0,
    );
  }
  for (const s of game.survivors) {
    const visible = killerSight(game, k, s);
    const status = visible ? ({ healthy: 0.1, injured: 0.35, downed: 0.65, hooked: 0.85, carried: 1, escaped: 0, sacrificed: 0 })[s.status] ?? 0 : 0;
    obs.push(
      visible ? (s.x - k.x) / w : 0,
      visible ? (s.y - k.y) / h : 0,
      status,
      visible ? 1 : 0,
      visible ? Math.min(1, Math.hypot(s.x - k.x, s.y - k.y) / Math.hypot(w, h)) : 0,
    );
  }
  for (const gate of game.gates) {
    const known = ai.knownGateIds?.includes(gate.id) || false;
    obs.push(known ? (gate.x - k.x) / w : 0, known ? (gate.y - k.y) / h : 0, known ? 1 : 0);
  }
  const mapIds = ["nightfall-overgrowth", "nightfall-broken-circuit", "nightfall-hollow-grounds", "nightfall-mothers-dwelling"];
  for (const id of mapIds) obs.push(game.layout.mapId === id ? 1 : 0);
  if (obs.length !== 75) throw new Error("Observation contract mismatch: expected 75, got " + obs.length);
  return obs.map((value) => Math.max(-1, Math.min(1, Number(value) || 0)));
}

function info() {
  return {
    time: Number(game.time.toFixed(2)),
    map: game.layout.mapName,
    mapId: game.layout.mapId,
    killerState: game.killer.ai.state,
    gensDone: game.gensDone,
    hits: game.killer.stats.hits,
    downs: game.killer.stats.downs,
    hooks: game.killer.stats.hooks,
    sacrifices: game.killer.stats.sacrifices,
    escapes: countEscapes(),
    selfUnhookAttempts: game.survivors.reduce((total, survivor) => total + (survivor.selfUnhookAttempts || 0), 0),
    selfUnhookSuccesses: game.survivors.reduce((total, survivor) => total + (survivor.selfUnhookSuccesses || 0), 0),
    selfUnhookFailures: game.survivors.reduce((total, survivor) => total + (survivor.selfUnhookFailures || 0), 0),
    survivorStatuses: game.survivors.reduce((counts, survivor) => {
      counts[survivor.status] = (counts[survivor.status] || 0) + 1;
      return counts;
    }, {}),
    survivorsRemaining: game.survivors.filter((survivor) => !["escaped", "sacrificed"].includes(survivor.status)).length,
    gatesOpen: game.gates.filter((gate) => gate.open).length,
    winner: game.result?.winner || null,
    outcome: game.result?.playerOutcome || null,
    lastRlAction: Number(game.rlTrainingAction) || 0,
    rlGeneratorOrder: (game.rlGeneratorOrder || game.generators).map((gen) => gen.id),
    rlTrainingTargetId: game.killer.ai.rlTrainingTarget?.id || null,
    rewardBreakdown: lastRewardBreakdown,
    ...(lastStepTimingsMs ? { stepTimingsMs: lastStepTimingsMs } : {}),
  };
}

function reset(message) {
  game?.destroy?.();
  seedRandom(message.seed);
  episodeSeconds = Math.max(60, Math.min(600, Number(message.episodeSeconds) || 240));
  game = new Game({
    canvas: null,
    layout: message.mapId ? createArenaLayout(message.mapId) : undefined,
    config: {
      mode: "killer",
      killerType: "stalker",
      simulationAI: true,
      simulationBalance: "standard",
      perks: [""],
      killerAddons: [""],
      rlTraining: true,
      recorderTesting: false,
    },
    input,
    audio,
    settings: { sound: false, debug: false },
    onSnapshot: () => {},
    onEnd: () => {},
  });
  // Randomize action slots per episode; observation slots share this order.
  game.rlGeneratorOrder = game.generators.slice();
  for (let i = game.rlGeneratorOrder.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [game.rlGeneratorOrder[i], game.rlGeneratorOrder[j]] = [game.rlGeneratorOrder[j], game.rlGeneratorOrder[i]];
  }
  if (game.rlGeneratorOrder.length !== 7) throw new Error("RL action contract requires exactly seven generators.");
  game.rlTrainingAction = 0;
  lastRewardBreakdown = null;
  lastStepTimingsMs = null;
  previous = {
    hits: game.killer.stats.hits,
    downs: game.killer.stats.downs,
    hooks: game.killer.stats.hooks,
    sacrifices: game.killer.stats.sacrifices,
    kicks: game.killer.stats.kicks,
    gensDone: game.gensDone,
    escapes: countEscapes(),
    progress: game.generators.reduce((sum, gen) => sum + gen.progress, 0),
  };
  return { observation: snapshot(), info: info() };
}

function step(action) {
  if (!game) throw new Error("Send reset before step.");
  game.rlTrainingAction = Math.max(0, Math.min(7, Math.floor(Number(action) || 0)));
  // Give each strategic generator-target choice a stable three-second window.
  // Native chase, pickup, carry, and search logic continues running every frame.
  const updateStartedAt = performance.now();
  for (let i = 0; i < 180 && !game.ended && game.time < episodeSeconds; i++) game.update(1 / 60);
  const updateLoopMs = performance.now() - updateStartedAt;
  const current = {
    hits: game.killer.stats.hits,
    downs: game.killer.stats.downs,
    hooks: game.killer.stats.hooks,
    sacrifices: game.killer.stats.sacrifices,
    kicks: game.killer.stats.kicks,
    gensDone: game.gensDone,
    escapes: countEscapes(),
    progress: game.generators.reduce((sum, gen) => sum + gen.progress, 0),
  };
  // Prioritize converting pressure into sacrifices, while still rewarding
  // hooks and generator regression. Escapes and completed generators are costly.
  const terminated = !!game.ended;
  const truncated = !terminated && game.time >= episodeSeconds;
  lastRewardBreakdown = {
    hits: (current.hits - previous.hits) * 0.2,
    downs: (current.downs - previous.downs) * 0.5,
    hooks: (current.hooks - previous.hooks) * 1.3,
    sacrifices: (current.sacrifices - previous.sacrifices) * 4,
    generatorsCompleted: -(current.gensDone - previous.gensDone) * 1.5,
    escapes: -(current.escapes - previous.escapes) * 2.25,
    survivorRepairProgress: -Math.max(0, current.progress - previous.progress) * 0.01,
    generatorKicks: (current.kicks - previous.kicks) * 0.15,
    generatorRegression: Math.max(0, previous.progress - current.progress) * 0.01,
    timeCost: -0.015,
    terminalOutcome: terminated ? (game.result?.winner === "killer" ? 8 : -8) : 0,
    timeLimitPenalty: truncated ? -(3 + current.gensDone * 0.75 + current.escapes * 0.5) : 0,
  };
  const reward = Object.values(lastRewardBreakdown).reduce((sum, value) => sum + value, 0);
  previous = current;
  const snapshotStartedAt = performance.now();
  const observation = snapshot();
  const snapshotMs = performance.now() - snapshotStartedAt;
  lastStepTimingsMs = {
    updateLoopMs: Number(updateLoopMs.toFixed(3)),
    snapshotMs: Number(snapshotMs.toFixed(3)),
  };
  return { observation, reward, terminated, truncated, info: info() };
}

for await (const line of rl) {
  try {
    const message = JSON.parse(line);
    if (message.type === "shutdown") break;
    const result = message.type === "reset" ? reset(message) : message.type === "step" ? step(message.action) : null;
    if (!result) throw new Error("Unknown bridge command.");
    process.stdout.write(JSON.stringify(result) + "\n");
  } catch (error) {
    process.stdout.write(JSON.stringify({ error: error?.stack || String(error) }) + "\n");
  }
}
game?.destroy?.();
await vite.close();
