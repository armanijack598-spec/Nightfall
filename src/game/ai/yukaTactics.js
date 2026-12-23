// Tactical helpers backed by Yuka's MIT-licensed perception memory and fuzzy inference.
import {
  MemorySystem,
  FuzzyModule,
  FuzzyVariable,
  FuzzyRule,
  FuzzyAND,
  LeftShoulderFuzzySet,
  TriangularFuzzySet,
  RightShoulderFuzzySet,
} from "yuka";

export function createMemorySystem(memorySpan = 8) {
  const memory = new MemorySystem();
  memory.memorySpan = memorySpan;
  return memory;
}

export function rememberEntity(holder, key, entity, x, y, time) {
  if (!holder[key]) holder[key] = createMemorySystem(8);
  const memory = holder[key];
  if (!memory.hasRecord(entity)) memory.createRecord(entity);
  const record = memory.getRecord(entity);
  record.lastSensedPosition.set(x, y, 0);
  record.timeLastSensed = time;
  record.visible = true;
  return record;
}

export function recallEntity(memory, entity, time) {
  if (!memory || !entity || !memory.hasRecord(entity)) return null;
  const record = memory.getRecord(entity);
  if (time - record.timeLastSensed > memory.memorySpan) return null;
  return {
    x: record.lastSensedPosition.x,
    y: record.lastSensedPosition.y,
    t: record.timeLastSensed,
  };
}

function buildTargetEvaluator() {
  const module = new FuzzyModule();
  const distance = new FuzzyVariable();
  const close = new LeftShoulderFuzzySet(0, 100, 260);
  const medium = new TriangularFuzzySet(180, 420, 680);
  const far = new RightShoulderFuzzySet(520, 800, 1000);
  distance.add(close).add(medium).add(far);
  const vulnerability = new FuzzyVariable();
  const healthy = new LeftShoulderFuzzySet(0, 10, 40);
  const injured = new TriangularFuzzySet(20, 55, 85);
  const downed = new RightShoulderFuzzySet(65, 85, 100);
  vulnerability.add(healthy).add(injured).add(downed);
  const desirability = new FuzzyVariable();
  const low = new LeftShoulderFuzzySet(0, 20, 45);
  const moderate = new TriangularFuzzySet(30, 55, 80);
  const high = new RightShoulderFuzzySet(65, 85, 100);
  desirability.add(low).add(moderate).add(high);
  module.addFLV("distance", distance).addFLV("vulnerability", vulnerability).addFLV("desirability", desirability);
  module.addRule(new FuzzyRule(new FuzzyAND(close, healthy), moderate));
  module.addRule(new FuzzyRule(new FuzzyAND(close, injured), high));
  module.addRule(new FuzzyRule(new FuzzyAND(close, downed), high));
  module.addRule(new FuzzyRule(new FuzzyAND(medium, healthy), low));
  module.addRule(new FuzzyRule(new FuzzyAND(medium, injured), moderate));
  module.addRule(new FuzzyRule(new FuzzyAND(medium, downed), high));
  module.addRule(new FuzzyRule(new FuzzyAND(far, healthy), low));
  module.addRule(new FuzzyRule(new FuzzyAND(far, injured), low));
  module.addRule(new FuzzyRule(new FuzzyAND(far, downed), moderate));
  return module;
}

function buildThreatEvaluator() {
  const module = new FuzzyModule();
  const distance = new FuzzyVariable();
  const close = new LeftShoulderFuzzySet(0, 100, 280);
  const medium = new TriangularFuzzySet(180, 390, 650);
  const far = new RightShoulderFuzzySet(520, 780, 1000);
  distance.add(close).add(medium).add(far);
  const visibility = new FuzzyVariable();
  const hidden = new LeftShoulderFuzzySet(0, 0.1, 0.45);
  const seen = new RightShoulderFuzzySet(0.55, 0.9, 1);
  visibility.add(hidden).add(seen);
  const urgency = new FuzzyVariable();
  const low = new LeftShoulderFuzzySet(0, 18, 42);
  const moderate = new TriangularFuzzySet(28, 52, 76);
  const high = new RightShoulderFuzzySet(62, 82, 100);
  urgency.add(low).add(moderate).add(high);
  module.addFLV("distance", distance).addFLV("visibility", visibility).addFLV("urgency", urgency);
  module.addRule(new FuzzyRule(new FuzzyAND(close, seen), high));
  module.addRule(new FuzzyRule(new FuzzyAND(close, hidden), moderate));
  module.addRule(new FuzzyRule(new FuzzyAND(medium, seen), moderate));
  module.addRule(new FuzzyRule(new FuzzyAND(medium, hidden), low));
  module.addRule(new FuzzyRule(new FuzzyAND(far, seen), low));
  module.addRule(new FuzzyRule(new FuzzyAND(far, hidden), low));
  return module;
}

const targetEvaluator = buildTargetEvaluator();
const threatEvaluator = buildThreatEvaluator();

export function scoreKillerTarget(distance, status, recentlyUnhooked = false) {
  const vulnerability = status === "downed" ? 100 : status === "injured" ? 55 : 0;
  targetEvaluator.fuzzify("distance", Math.max(0, Math.min(1000, distance)));
  targetEvaluator.fuzzify("vulnerability", vulnerability);
  const score = targetEvaluator.defuzzify("desirability", FuzzyModule.DEFUZ_TYPE.CENTROID);
  return score * (recentlyUnhooked ? 0.16 : 1);
}

export function scoreSurvivorThreat(distance, recentlySeen, killerCarrying = false) {
  threatEvaluator.fuzzify("distance", Math.max(0, Math.min(1000, distance)));
  threatEvaluator.fuzzify("visibility", recentlySeen ? 1 : 0);
  const score = threatEvaluator.defuzzify("urgency", FuzzyModule.DEFUZ_TYPE.CENTROID);
  return score * (killerCarrying ? 0.35 : 1);
}
