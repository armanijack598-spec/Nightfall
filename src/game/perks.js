export const SURVIVOR_ITEMS = [
  { id: "medkit", name: "Med-Kit", charges: 24, description: "Use while healing yourself or another Survivor. Increases healing speed by 50% and consumes charges while healing." },
  { id: "toolbox", name: "Toolbox", charges: 20, description: "Use while repairing a Generator. Increases repair speed by 50% and consumes charges while repairing." },
];

// Extensible perk system: definitions + modifier aggregation
import sourceCatalogue from "./sourceCatalogue.json";
export const SURVIVOR_PERKS = [
  {
    id: "field_mechanic",
    name: "Field Mechanic",
    role: "survivor",
    icon: "Wrench",
    description: "While repairing a Generator:\n• Repair speed is increased by 15%.\n• Skill Check success zones are 40% larger.",
    effects: { repairSpeed: 1.15, skillZone: 1.4 },
  },
  {
    id: "combat_medic",
    name: "Combat Medic",
    role: "survivor",
    icon: "HeartPulse",
    description: "Your healing and recovery actions are faster:\n• Healing another Survivor: +25%.\n• Self-healing: +20%.\n• Recovering a downed Survivor: +20%.",
    effects: { healSpeed: 1.25, selfHealSpeed: 1.2, reviveSpeed: 1.2 },
  },
  {
    id: "lightfoot",
    name: "Lightfoot",
    role: "survivor",
    icon: "Wind",
    description: "After vaulting a Window:\n• Vault speed is increased by 15%.\n• Gain 8% Haste for 2 seconds.\nPallet stuns last 0.5 seconds longer.",
    effects: { vaultSpeed: 1.15, palletStunBonus: 0.5, postVaultHaste: 1.08, postVaultHasteTime: 2 },
  },
  {
    id: "second_wind_legacy",
    name: "Second Wind (Legacy)",
    role: "survivor",
    icon: "Activity",
    description: "Your movement speed is increased by 2%. Your recovery speed while downed is increased by 35%.",
    effects: { runSpeed: 1.03, selfRecoverSpeed: 1.35 },
  },
  {
    id: "safe_hands",
    name: "Safe Hands",
    role: "survivor",
    icon: "Shield",
    description: "Your altruistic actions are faster:\n• Unhooking and rescuing: +20%.\n• Healing another Survivor: +8%.",
    effects: { rescueSpeed: 1.2, healSpeed: 1.08 },
  },
  {
    id: "quick_thinker",
    name: "Quick Thinker",
    role: "survivor",
    icon: "Zap",
    description: "Your movement speed is increased by 2%. Skill Check success zones are 10% larger.",
    effects: { runSpeed: 1.03, skillZone: 1.1 },
  },
];

export const KILLER_PERKS = [
  { id: "predator_instinct", name: "Predator Instinct", role: "killer", icon: "Eye", description: "The Auras of Survivors are revealed to you within 220 units.", effects: { auraRange: 220 } },
  { id: "savage_pursuit", name: "Savage Pursuit", role: "killer", icon: "Zap", description: "While chasing a Survivor, your movement speed is increased by 2%.", effects: { chaseSpeed: 1.02 } },
  { id: "hex_overgrowth", name: "Hex: Overgrowth", role: "killer", icon: "Skull", description: "Generators that are not being repaired regress an additional 0.25% of progress per second.", effects: { passiveRegression: 0.25 } },
  { id: "heavy_hand", name: "Heavy Hand", role: "killer", icon: "Hammer", description: "The duration of Pallet stuns is reduced by 20%.", effects: { stunResist: 0.2 } },
  { id: "closing_distance", name: "Closing Distance", role: "killer", icon: "Activity", description: "Your Basic Attack recovery is 15% faster.", effects: { attackCooldown: 0.9 } },
  { id: "hex_last_light", name: "Hex: Last Light", role: "killer", icon: "Flame", description: "During the Endgame, Survivor Auras are revealed within 700 units.", effects: { endgameAuraRange: 700 } },
  { id: "deadlock", name: "Deadlock", role: "killer", icon: "Lock", description: "Whenever a Generator is completed:\n• The most progressed remaining Generator is blocked for 14 seconds.", effects: { deadlockDuration: 14 } },
  {
    id: "brutal_strength",
    name: "Brutal Strength",
    role: "killer",
    icon: "Hammer",
    description: "Your Basic-break and Basic-vault speeds are increased:\n• Breaking Pallets: +35%.\n• Vaulting Windows: +15%.",
    effects: { palletBreakSpeed: 1.35, vaultSpeed: 1.15 },
  },
  {
    id: "enduring",
    name: "Enduring",
    role: "killer",
    icon: "Shield",
    description: "The duration of stuns is reduced by 35%. Your Basic Attack recovery is 10% faster.",
    effects: { stunResist: 0.35, attackCooldown: 0.9 },
  },
  {
    id: "whispers",
    name: "Whispers",
    role: "killer",
    icon: "Ear",
    description: "Your sound detection range is increased by 30%. Survivor Auras are revealed within 6 tiles.",
    effects: { clueRange: 1.3, auraRange: 6 * 32 },
  },
  {
    id: "ruin",
    name: "Hex: Ruin",
    role: "killer",
    icon: "Skull",
    description: "Generators that are not being repaired regress an additional 0.25% of progress per second. Damaging a Generator removes an additional 2% progress.",
    effects: { passiveRegression: 0.25, kickDamage: 2 },
  },
  {
    id: "relentless",
    name: "Relentless",
    role: "killer",
    icon: "Activity",
    description: "Your Basic Attack recovery time is reduced by 6%.",
    effects: { attackCooldown: 0.94 },
  },
  {
    id: "keen_senses",
    name: "Keen Senses",
    role: "killer",
    icon: "Eye",
    description: "Your sound clue detection range is increased by 15%.",
    effects: { clueRange: 1.15 },
  },
];

// Import the complete catalogue from the uploaded NIGHTFALL TRIALS source.
// Entries without a mapped effect remain selectable and are clearly marked catalogue-only in the menu.
const SURVIVOR_EFFECT_TEXT = {
  perfect_focus: "While performing a Skill Check:\n• Bonus Skill Check zones are 50% larger.",
  hyperfocus: "Hitting a Gold Skill Check grants +5 additional Generator progress.",
  steady_hands: "Skill Check success zones are 40% larger.",
  fixated: "Your movement speed is increased by 4%.",
  resilience: "While injured, your action speeds are increased by 9%: repair, heal, rescue, open gates and vault.",
  built_different: "You vault Windows 15% faster.",
  made_for_this: "Your Generator repair and self-healing speeds are increased by 4%.",
  field_medic: "Your self-healing speed is increased by 30%.",
  technician: "Failing a Skill Check does not create a noise notification for the Killer.",
  all_or_nothing: "Skill Check success zones and bonus zones are 20% larger.",
  nimble_fingers: "Skill Check needles move 15% slower.",
  streetwise: "Good Skill Checks grant +2 additional Generator progress.",
  adrenaline_rush: "When the Exit Gates are powered, heal one health state and gain 50% Haste for 4 seconds.",
  marathoner: "While outside the Killer's Terror Radius, your movement speed is increased by 6%.",
  sprint_burst: "When you start running, gain 50% Haste for 2 seconds and become Exhausted for 40 seconds.",
  lithe: "After a rushed Window vault, gain 50% Haste for 3 seconds. This Perk then goes on a 40-second cooldown.",
  dead_hard: "While running, press [F] to avoid a hit for 0.5 seconds. This Perk then goes on a 30-second cooldown.",
  iron_skin: "You can withstand one additional hit before being put into the Dying State.",
  last_stand: "While in the Dying State, your crawling speed is increased by 60%.",
  glass_cannon: "Your action speeds are increased by 50%. You are put into the Dying State by any successful hit.",
  hope: "When the Exit Gates are powered, your movement speed is increased by 5%.",
  wake_up: "Your Exit Gate opening speed is increased by 50%.",
  fast_track: "Your Exit Gate opening speed is increased by 15%.",
  sixth_sense: "The Killer's Aura is revealed to you within 480 units.",
  windows_opp: "The Auras of Pallets and Windows are revealed to you through obstacles.",
  empathy: "The Auras of Generators with progress are highlighted on your map.",
  clairvoyance: "The Aura of the Generator nearest to the Killer is highlighted on your map.",
  shadowborn: "Your vision range is increased by 30%.",
  hyperaware: "While injured, your vision range is increased by 15%.",
  blood_pact: "While injured, your movement speed is increased by 5%.",
  ghost_walker: "Your movement speed is increased by 2%.",
  shadow_meld: "While outside the Killer's Terror Radius, your movement speed is increased by 5%.",
  urban_evader: "Failed Skill Checks are silent, and Generator repair speed is increased by 3%.",
  spine_chill: "The Killer's Aura is revealed to you within 400 units.",
  kindred: "The Killer's Aura is revealed to you within 320 units.",
  saboteur: "Your recovery speed while in the Dying State is increased by 50%.",
  wiretap: "The Killer's Aura is revealed to you within 560 units.",
  quiet_step: "Your recovery speed while in the Dying State is increased by 10%.",
  low_profile: "While injured, your movement speed is increased by 2%.",
  overcome: "After vaulting, gain 20% Haste for 4 seconds.",
  deliverance: "Your unhooking speed is increased by 25%.",
  borrowed_time: "After being unhooked, gain Endurance for 10 seconds and 10% Haste for 10 seconds.",
  wells_make_it: "After unhooking another Survivor, heal other Survivors 100% faster for 90 seconds.",
  botany_knowledge: "Your self-healing speed is increased by 20%.",
  unbreakable: "Your recovery speed while in the Dying State is increased by 35%. Once per Trial, fully recover from the Dying State without help.",
  second_wind: "Your self-healing speed is increased by 15%.",
  self_medicate: "You can heal yourself without a Med-Kit. Your self-healing speed is increased by 25%.",
  no_mither: "Your movement speed is increased by 4%. The Killer's Aura is revealed to you within 640 units.",
  high_stakes: "Gold Skill Checks grant +3 additional Generator progress. Failed Skill Checks cause 3% more Generator regression.",
  buckle_up: "Your recovery speed while in the Dying State is increased by 20%.",
  safety_net: "After being unhooked, gain 2 additional seconds of hit protection.",
  safe_harbor: "Your recovery speed while in the Dying State is increased by 15%."
};
const sourceSurvivorPerks = sourceCatalogue.PERKS.map((perk) => {
  const supportedEffects = {
    perfect_focus: { bonusSkillZone: 1.5 },
    hyperfocus: { bonusSkillProgress: 5 },
    steady_hands: { skillZone: 1.4 },
    fixated: { runSpeed: 1.04 },
    resilience: { resilience: true },
    built_different: { vaultSpeed: 1.15 },
    made_for_this: { repairSpeed: 1.04, selfHealSpeed: 1.04 },
    field_medic: { selfHealSpeed: 1.3 },
    technician: { silentSkillFail: true },
    all_or_nothing: { skillZone: 1.2, bonusSkillZone: 1.2 },
    nimble_fingers: { skillSweepSpeed: 0.85 },
    adrenaline_rush: { endgameHaste: 1.5, endgameHasteTime: 4 },
    marathoner: { outsideTerrorSpeed: 1.06 },
    sprint_burst: { chaseHaste: 1.5, chaseHasteTime: 2, chaseCooldown: 40 },
    lithe: { postVaultHaste: 1.5, postVaultHasteTime: 3, postVaultCooldown: 40 },
    dead_hard: { deadHard: true },
    iron_skin: { extraHit: true },
    last_stand: { crawlSpeed: 1.6 },
    glass_cannon: { allActionSpeed: 1.5, oneHitDown: true },
    hope: { endgameRunSpeed: 1.05 },
    wake_up: { gateSpeed: 1.5 },
    fast_track: { gateSpeed: 1.2 },
    sixth_sense: { survivorAuraRange: 480 },
    windows_opp: { showPalletAuras: true },
    empathy: { showStartedGenerators: true },
    clairvoyance: { nearestGeneratorAura: true },
    shadowborn: { visionRangeMult: 1.3 },
    hyperaware: { injuredVisionMult: 1.15 },
    blood_pact: { injuredRunSpeed: 1.05 },
    ghost_walker: { runSpeed: 1.02 },
    shadow_meld: { outsideTerrorSpeed: 1.05 },
    urban_evader: { silentSkillFail: true, repairSpeed: 1.03 },
    spine_chill: { survivorAuraRange: 400 },
    saboteur: { selfRecoverSpeed: 1.5 },
    wiretap: { survivorAuraRange: 560 },
    quiet_step: { selfRecoverSpeed: 1.1 },
    low_profile: { injuredRunSpeed: 1.02 },
    overcome: { postVaultHaste: 1.2, postVaultHasteTime: 4 },
    deliverance: { rescueSpeed: 1.25 },
    borrowed_time: { unhookEnduranceTime: 10, unhookHaste: 1.1, unhookHasteTime: 10 },
    wells_make_it: { wellMakeIt: true },
    high_stakes: { bonusSkillProgress: 3, skillFailPenaltyMult: 1.03 },
    botany_knowledge: { selfHealSpeed: 1.2 },
    buckle_up: { selfRecoverSpeed: 1.2 },
    safety_net: { unhookProtectionTime: 2 },
    safe_harbor: { selfRecoverSpeed: 1.15 },
    no_mither: { runSpeed: 1.04, survivorAuraRange: 640 },
    kindred: { survivorAuraRange: 320 },
    unbreakable: { selfRecoverSpeed: 1.35, unbreakable: true },
    second_wind: { selfHealSpeed: 1.15 },
    self_medicate: { selfHealSpeed: 1.25 },

  };
  return {
    id: perk.id,
    name: perk.name,
    role: "survivor",
    icon: "BookOpen",
    sourceIcon: perk.icon,
    description: SURVIVOR_EFFECT_TEXT[perk.id] || perk.desc || "This Perk has no description in the source catalogue yet.",
    category: perk.tag,
    unlock: perk.unlock,
    effects: supportedEffects[perk.id] || {},
    implemented: !!supportedEffects[perk.id],
    source: "uploaded_catalogue",
  };
});

for (const perk of sourceSurvivorPerks) {
  if (!SURVIVOR_PERKS.some((existing) => existing.id === perk.id)) SURVIVOR_PERKS.push(perk);
}

// Original perks are built around clear choices, useful synergies and a real gameplay trade-off.
const ORIGINAL_SURVIVOR_PERKS = [
  { id: "last_breath", name: "Last Breath", role: "survivor", icon: "Wind", description: "While Downed, crawl 35% faster, but your bleed-out timer is 10% shorter.", effects: { crawlSpeed: 1.35, bleedoutDurationMult: 0.9 }, implemented: true, source: "original" },
  { id: "rally_cry", name: "Rally Cry", role: "survivor", icon: "HeartPulse", description: "When you unhook a Survivor, both of you gain 8% Haste for 4 seconds. Your unhooking speed is also increased by 10%.", effects: { rescueSpeed: 1.1, rescueHaste: 1.08, rescueHasteTime: 4 }, implemented: true, source: "original" },
  { id: "circuit_medic", name: "Circuit Medic", role: "survivor", icon: "HeartPulse", description: "You heal other Survivors 20% faster, but heal yourself 10% slower.", effects: { healSpeed: 1.2, selfHealSpeed: 0.9 }, implemented: true, source: "original" },
  { id: "quick_repair", name: "Quick Repair", role: "survivor", icon: "Wrench", description: "• Repair Generators 10% faster.\n• Skill Check needles move 10% faster.", effects: { repairSpeed: 1.1, skillSweepSpeed: 1.1 }, implemented: true, source: "original" },
  { id: "last_resort", name: "Last Resort", role: "survivor", icon: "ShieldCheck", description: "Once per Trial, choose one guaranteed escape: fully recover from the Dying State without help, or guarantee a self-unhook during your second Hook Stage. Using either option consumes the Perk.", effects: { unbreakable: true, selfUnhookGuaranteed: true }, implemented: true, source: "original" },
];
for (const perk of ORIGINAL_SURVIVOR_PERKS) {
  if (!SURVIVOR_PERKS.some((existing) => existing.id === perk.id)) SURVIVOR_PERKS.push(perk);
}

const supportedKillerEffects = {
  hex_devour: { speedPerHook: 0.04 },
  save_best: { skillZonePressure: 1 },
  hex_ruin: { skillFailPenaltyMult: 1.15 },
  hex_noed: { endgameSpeed: 1.25 },
  unnerving: { skillSweepSpeed: 1.2 },
  play_food: { speedPerGen: 0.03 },
  fire_up: { speedPerGen: 0.04 },
  rancor: { endgameAuraRange: 640 },
  gearhead: { genHitPenalty: 8 },
  no_way_out: { gateSlow: 1.35 },
  nurses_calling: { trackHealing: true },
  thanatophobia: { skillFailSpeedBoost: 1.1 },
  merciless_storm: { skillZonePressure: 0.92 },
  lockdown: { passiveRegression: 0.2 },
  iron_grip: { gateSlow: 1.12 },
  chain_hunt: { auraRange: 320 },
  corrupt: { corruptBlock: true },
};
const KILLER_EFFECT_TEXT = {
  hex_devour: "Each time a Survivor is hooked, your movement speed increases by 4%.",
  save_best: "Each time you hit a different Survivor, your next Skill Check pressure effect is reduced. Stacks up to 5 times.",
  hex_ruin: "Failed Skill Checks cause 15% more Generator progress loss.",
  hex_noed: "When all Generators are completed, your movement speed is increased by 25%.",
  unnerving: "Survivor Skill Check needles move 20% faster.",
  play_food: "For each Generator completed, your movement speed is increased by 3%.",
  fire_up: "For each Generator completed, your movement speed is increased by 4%.",
  rancor: "During the Endgame, Survivor Auras are revealed within 640 units.",
  gearhead: "Hitting a Survivor who is repairing a Generator removes 8% of that Generator’s progress.",
  no_way_out: "Exit Gate opening actions take 35% longer.",
  nurses_calling: "Healing Survivors can be tracked by the Killer.",
  thanatophobia: "When a Survivor fails a Skill Check, your movement speed is increased by 10%.",
  merciless_storm: "Survivor Skill Check success zones are reduced by 8%.",
  lockdown: "Generators that are not being repaired regress an additional 0.2% of progress per second.",
  iron_grip: "Exit Gate opening actions take 12% longer.",
  chain_hunt: "Survivor Auras are revealed within 320 units.",
  corrupt: "At the start of the Trial, 2 Generators are blocked for 30 seconds."
};
const sourceKillerPerks = sourceCatalogue.KILLER_PERKS.map((perk) => ({
  id: perk.id,
  name: perk.name,
  role: "killer",
  icon: "BookOpen",
  description: KILLER_EFFECT_TEXT[perk.id] || perk.desc || "This Perk has no description in the source catalogue yet.",
  effects: supportedKillerEffects[perk.id] || {},
  implemented: !!supportedKillerEffects[perk.id],
  source: "uploaded_catalogue",
}));
for (const perk of sourceKillerPerks) {
  if (!KILLER_PERKS.some((existing) => existing.id === perk.id)) KILLER_PERKS.push(perk);
}

// Additional original Killer perks bring both roles to the same catalogue size.
// Each uses modifier hooks consumed by the game engine rather than placeholder effects.
const ORIGINAL_KILLER_PERKS = [
  ["scorched_circuit", "Scorched Circuit", "Kicking a Generator removes 4 additional progress. Unattended Generators regress 0.15% faster per second.", { kickDamage: 4, passiveRegression: 0.15 }],
  ["pressure_valve", "Pressure Valve", "After a Generator is completed, the most-progressed remaining Generator is blocked for 8 seconds.", { deadlockDuration: 8 }],
  ["clinical_instinct", "Clinical Instinct", "You can track Survivors while they heal themselves or another Survivor.", { trackHealing: true }],
  ["cruel_calibration", "Cruel Calibration", "Survivor Skill Check success zones are reduced by 12%.", { skillZonePressure: 0.88 }],
  ["rattled_nerves", "Rattled Nerves", "Survivor Skill Check needles move 15% faster.", { skillSweepSpeed: 1.15 }],
  ["splintered_maul", "Splintered Maul", "Pallet stun duration is reduced by 25%.", { stunResist: 0.25 }],
  ["demolition_order", "Demolition Order", "Pallets take 25% less time to break.", { palletBreakSpeed: 1.25 }],
  ["aftershock", "Aftershock", "Hitting a Survivor who is repairing removes 5% Generator progress.", { genHitPenalty: 5 }],
  ["gatekeeper_protocol", "Gatekeeper Protocol", "Exit Gate opening actions take 20% longer.", { gateSlow: 1.2 }],
  ["blackout_clause", "Blackout Clause", "Unattended Generators regress an additional 0.3% progress per second.", { passiveRegression: 0.3 }],
  ["rust_and_ruin", "Rust and Ruin", "Kicking a Generator removes 3 additional progress.", { kickDamage: 3 }],
  ["last_barrier", "Last Barrier", "When a Generator is completed, block the most-progressed remaining Generator for 11 seconds.", { deadlockDuration: 11 }],
  ["false_start", "False Start", "At the start of the Trial, two Generators are blocked for 30 seconds; Survivor Skill Checks are 5% harder.", { corruptBlock: true, skillZonePressure: 0.95 }],
  ["surgical_pressure", "Surgical Pressure", "Healing Survivors can be tracked, and their Skill Check needles move 10% faster.", { trackHealing: true, skillSweepSpeed: 1.1 }],
  ["fracture_point", "Fracture Point", "Pallet stuns are 20% shorter and Pallets break 10% faster.", { stunResist: 0.2, palletBreakSpeed: 1.1 }],
  ["generator_tax", "Generator Tax", "Hitting a repairing Survivor removes 4% Generator progress; unattended Generators regress an additional 0.1% per second.", { genHitPenalty: 4, passiveRegression: 0.1 }],
  ["locked_out", "Locked Out", "Exit Gate opening actions take 15% longer; the most-progressed Generator is blocked for 6 seconds after a completion.", { gateSlow: 1.15, deadlockDuration: 6 }],
  ["pressure_spike", "Pressure Spike", "Survivor Skill Check success zones are reduced by 8%, and needles move 8% faster.", { skillZonePressure: 0.92, skillSweepSpeed: 1.08 }],
  ["iron_rebuke", "Iron Rebuke", "Pallet stuns are 30% shorter. Hitting a repairing Survivor removes 3% Generator progress.", { stunResist: 0.3, genHitPenalty: 3 }],
  ["wrecking_crew", "Wrecking Crew", "Pallets break 20% faster. Kicking Generators removes 2 additional progress.", { palletBreakSpeed: 1.2, kickDamage: 2 }],
  ["hex_static", "Hex: Static", "Unattended Generators regress an additional 0.2% per second and Survivor Skill Check needles move 10% faster.", { passiveRegression: 0.2, skillSweepSpeed: 1.1 }],
  ["closed_circuit", "Closed Circuit", "The most-progressed remaining Generator is blocked for 9 seconds whenever a Generator is completed.", { deadlockDuration: 9 }],
  ["triage_hunter", "Triage Hunter", "Healing Survivors can be tracked; Exit Gate opening actions take 10% longer.", { trackHealing: true, gateSlow: 1.1 }],
  ["pressure_bomb", "Pressure Bomb", "Kicking a Generator removes 5 additional progress, but does not increase passive regression.", { kickDamage: 5 }],
  ["hex_dread", "Hex: Dread", "Survivor Skill Check success zones are reduced by 10%; unattended Generators regress an additional 0.1% per second.", { skillZonePressure: 0.9, passiveRegression: 0.1 }],
  ["hard_reset", "Hard Reset", "Hitting a Survivor while they repair removes 6% Generator progress.", { genHitPenalty: 6 }],
  ["breach_protocol", "Breach Protocol", "Exit Gates take 25% longer to open and Pallet stuns are 15% shorter.", { gateSlow: 1.25, stunResist: 0.15 }],
];
for (const [id, name, description, effects] of ORIGINAL_KILLER_PERKS) {
  KILLER_PERKS.push({ id, name, role: "killer", icon: "Skull", description, effects, implemented: true, source: "original" });
}

export const ADDON_CATALOGUE = sourceCatalogue.ADDONS.map((addon) => ({
  id: addon.id,
  name: addon.name,
  rarity: addon.rarity,
  description: ({
    scraps_wire: "Bonus Skill Check zones are 50% larger.",
    clean_cloth: "Your self-healing speed is increased by 15%.",
    rusted_key: "The first Generator you repair starts with 25% progress.",
    map_fragment: "Pallet and Hook Auras are revealed. The nearest unfinished Generator is highlighted.",
    styptic: "Gain a 15% chance to avoid a hit.",
    gauze: "Your self-healing speed is increased by 25%.",
    syringe: "Your self-healing speed is increased by 50%.",
    spring_insert: "Sprint Burst's cooldown is reduced by 3 seconds.",
    worn_leather: "Your movement speed is increased by 8%.",
    lucky_coin: "Gain a 20% chance to avoid a hit.",
    cracked_watch: "The progress penalty for a failed Skill Check is reduced by 5%.",
    polished_lens: "Skill Check needles move 15% slower.",
    greased_gears: "Good Skill Checks grant +2 additional Generator progress.",
    firecracker: "Pallet stuns last 2 seconds longer.",
    broken_compass: "The Killer's Aura is revealed to you within 400 units.",
    stress_pill: "Your recovery speed while in the Dying State is increased by 15%."
  })[addon.id] || "This Add-on's effect is not currently active in gameplay.",
  implemented: false,
  source: "uploaded_catalogue",
}));;
ADDON_CATALOGUE.push(
  { id: "field_dressing", name: "Field Dressing", rarity: "UNCOMMON", description: "Your self-healing speed is increased by 15%, but your Generator repair speed is reduced by 4%.", implemented: true, source: "custom" },
  { id: "signal_thread", name: "Signal Thread", rarity: "RARE", description: "The Killer's Aura is revealed to you within 280 units.", implemented: true, source: "custom" },
  { id: "pocket_compass", name: "Pocket Compass", rarity: "VERY RARE", description: "The Auras of Pallets and Windows are revealed. The nearest unfinished Generator is highlighted.", implemented: true, source: "custom" },
  { id: "tuned_coil", name: "Tuned Coil", rarity: "UNCOMMON", description: "Skill Check success zones are 18% larger, but Skill Check needles move 8% faster.", implemented: true, source: "custom" },
  { id: "reinforced_boots", name: "Reinforced Boots", rarity: "RARE", description: "Your movement speed is increased by 3%, but your vaulting speed is reduced by 5%.", implemented: true, source: "custom" },
  { id: "quick_patch", name: "Quick Patch", rarity: "VERY RARE", description: "Your Generator repair speed is increased by 8%, but failed Skill Check penalties are 15% greater.", implemented: true, source: "custom" },
  { id: "medic_wrap", name: "Medic Wrap", rarity: "UNCOMMON", description: "Your healing speed when healing others is increased by 15%. Your self-healing speed is increased by 5%.", implemented: true, source: "custom" },
  { id: "spare_cell", name: "Spare Cell", rarity: "RARE", description: "Your first Generator starts with 8% progress. Good Skill Checks grant +1 additional progress.", implemented: true, source: "custom" },
  { id: "chalk_marks", name: "Chalk Marks", rarity: "ASHEN", description: "The Auras of Pallets and Windows are revealed through obstacles.", implemented: true, source: "custom" },
  { id: "silent_solder", name: "Silent Solder", rarity: "VERY RARE", description: "Failed Skill Checks do not create a noise notification for the Killer, but your Generator repair speed is reduced by 5%.", implemented: true, source: "custom" }
);
for (const addon of ADDON_CATALOGUE) addon.implemented = !addon.description.includes("not currently active");

export const KILLER_ADDONS = [
  { id: "stalker_01", killer: "stalker", name: "Echo Fang", rarity: "UNCOMMON", description: "Lunge distance +15%; basic attack recovery +5%.", effects: {"abilityRangeMult": 1.15, "attackCooldown": 1.05} },
  { id: "stalker_02", killer: "stalker", name: "Black Ichor", rarity: "ASHEN", description: "Ability cooldown -15%; movement speed -3%.", effects: {"abilityCooldownMult": 0.85, "moveSpeedMult": 0.97} },
  { id: "stalker_03", killer: "stalker", name: "Honed Claw", rarity: "ASHEN", description: "Attack recovery -10%; lunge duration -8%.", effects: {"attackCooldown": 0.9, "abilityDurationMult": 0.92} },
  { id: "stalker_04", killer: "stalker", name: "Dull Mirror", rarity: "ASHEN", description: "Aura reveal range +18%; lunge speed -4%.", effects: {"auraRangeBonus": 90, "abilitySpeedMult": 0.96} },
  { id: "stalker_05", killer: "stalker", name: "Frayed Tendon", rarity: "ASHEN", description: "Lunge speed +7%; lunge duration -10%.", effects: {"abilitySpeedMult": 1.07, "abilityDurationMult": 0.9} },
  { id: "stalker_06", killer: "stalker", name: "Sooted Lens", rarity: "ASHEN", description: "Sound detection +12%; attack windup +4%.", effects: {"clueRangeMult": 1.12, "attackWindupMult": 1.04} },
  { id: "stalker_07", killer: "stalker", name: "Hollow Bell", rarity: "UNCOMMON", description: "Lunge cooldown -8%; aura range -8%.", effects: {"abilityCooldownMult": 0.92, "auraRangeMult": 0.92} },
  { id: "stalker_08", killer: "stalker", name: "Razor Thread", rarity: "UNCOMMON", description: "Attack recovery -6%; pallet break time +6%.", effects: {"attackCooldown": 0.94, "palletBreakSpeed": 0.94} },
  { id: "stalker_09", killer: "stalker", name: "Night Resin", rarity: "UNCOMMON", description: "Lunge hit reach +10%; movement speed -2%.", effects: {"abilityRangeMult": 1.1, "moveSpeedMult": 0.98} },
  { id: "stalker_10", killer: "stalker", name: "Vein Compass", rarity: "UNCOMMON", description: "Aura range +12%; clue radius -5%.", effects: {"auraRangeBonus": 55, "clueRangeMult": 0.95} },
  { id: "stalker_11", killer: "stalker", name: "Blackened Nail", rarity: "VERY RARE", description: "Attack recovery -12%; attack windup +7%.", effects: {"attackCooldown": 0.88, "attackWindupMult": 1.07} },
  { id: "stalker_12", killer: "stalker", name: "Wicked Filament", rarity: "RARE", description: "Lunge speed +12%; cooldown +8%.", effects: {"abilitySpeedMult": 1.12, "abilityCooldownMult": 1.08} },
  { id: "stalker_13", killer: "stalker", name: "Glass Fang", rarity: "RARE", description: "Lunge reach +20%; lunge speed -6%.", effects: {"abilityRangeMult": 1.2, "abilitySpeedMult": 0.94} },
  { id: "stalker_14", killer: "stalker", name: "Mute Chime", rarity: "RARE", description: "Sound clue radius +25%; aura range -10%.", effects: {"clueRangeMult": 1.25, "auraRangeMult": 0.9} },
  { id: "stalker_15", killer: "stalker", name: "Sable Heart", rarity: "RARE", description: "Move +4% while chasing; carry speed -5%.", effects: {"chaseSpeed": 1.04, "carrySpeedMult": 0.95} },
  { id: "stalker_16", killer: "stalker", name: "Cinder Crown", rarity: "RARE", description: "Lunge duration +18%; cooldown +12%.", effects: {"abilityDurationMult": 1.18, "abilityCooldownMult": 1.12} },
  { id: "stalker_17", killer: "stalker", name: "Widow Glass", rarity: "VERY RARE", description: "Aura range +25%; attack recovery +8%.", effects: {"auraRangeBonus": 120, "attackCooldown": 1.08} },
  { id: "stalker_18", killer: "stalker", name: "Rift Talon", rarity: "VERY RARE", description: "Lunge reach +25%; lunge speed +5%.", effects: {"abilityRangeMult": 1.25, "abilitySpeedMult": 1.05} },
  { id: "stalker_19", killer: "stalker", name: "Blood Dial", rarity: "VERY RARE", description: "Cooldown -20%; windup +10%.", effects: {"abilityCooldownMult": 0.8, "attackWindupMult": 1.1} },
  { id: "stalker_20", killer: "stalker", name: "Ashen Veil", rarity: "VERY RARE", description: "Chase speed +7%; clue radius -12%.", effects: {"chaseSpeed": 1.07, "clueRangeMult": 0.88} },
  { id: "stalker_21", killer: "stalker", name: "Obsidian Eye", rarity: "IRIDESCENT", description: "Aura reveal +35%; lunge duration -12%.", effects: {"auraRangeBonus": 170, "abilityDurationMult": 0.88} },
  { id: "stalker_22", killer: "stalker", name: "Mourning Star", rarity: "IRIDESCENT", description: "Lunge reach +35%; attack recovery +12%.", effects: {"abilityRangeMult": 1.35, "attackCooldown": 1.12} },
  { id: "stalker_23", killer: "stalker", name: "Eclipse Shard", rarity: "IRIDESCENT", description: "Lunge speed +18%; cooldown +15%.", effects: {"abilitySpeedMult": 1.18, "abilityCooldownMult": 1.15} },
  { id: "stalker_24", killer: "stalker", name: "Heart of Static", rarity: "IRIDESCENT", description: "Chase speed +10%; sound detection -15%.", effects: {"chaseSpeed": 1.1, "clueRangeMult": 0.85} },
  { id: "stalker_25", killer: "stalker", name: "Last Reflection", rarity: "IRIDESCENT", description: "Aura range +50%; movement speed -6%.", effects: {"auraRangeBonus": 240, "moveSpeedMult": 0.94} },
  { id: "trapper_01", killer: "trapper", name: "Serrated Jaw", rarity: "UNCOMMON", description: "Trap pin +0.6s; attack recovery +4%.", effects: {"trapPinBonus": 0.6, "attackCooldown": 1.04} },
  { id: "trapper_02", killer: "trapper", name: "Spring Coil", rarity: "RARE", description: "Trap arms 25% faster; placement action +8%.", effects: {"trapArmSpeed": 1.25, "trapPlaceTimeMult": 1.08} },
  { id: "trapper_03", killer: "trapper", name: "Rusty Chain", rarity: "VERY RARE", description: "Trigger radius +20%; trap pin -0.2s.", effects: {"trapRadiusMult": 1.2, "trapPinBonus": -0.2} },
  { id: "trapper_04", killer: "trapper", name: "Bent Trigger", rarity: "ASHEN", description: "Trap radius +8%; trap arm time +8%.", effects: {"trapRadiusMult": 1.08, "trapArmSpeed": 0.92} },
  { id: "trapper_05", killer: "trapper", name: "Canvas Pouch", rarity: "ASHEN", description: "Carry speed +5%; trap pin -0.15s.", effects: {"carrySpeedMult": 1.05, "trapPinBonus": -0.15} },
  { id: "trapper_06", killer: "trapper", name: "Tin Clapper", rarity: "ASHEN", description: "Sound clues +15%; movement speed -2%.", effects: {"clueRangeMult": 1.15, "moveSpeedMult": 0.98} },
  { id: "trapper_07", killer: "trapper", name: "Worn Spring", rarity: "ASHEN", description: "Trap placement 10% faster; cooldown +5%.", effects: {"trapPlaceTimeMult": 0.9, "abilityCooldownMult": 1.05} },
  { id: "trapper_08", killer: "trapper", name: "Grease Jar", rarity: "UNCOMMON", description: "Trap arms 15% faster; aura range -6%.", effects: {"trapArmSpeed": 1.15, "auraRangeMult": 0.94} },
  { id: "trapper_09", killer: "trapper", name: "Barbed Wire", rarity: "UNCOMMON", description: "Trap pin +0.4s; attack windup +5%.", effects: {"trapPinBonus": 0.4, "attackWindupMult": 1.05} },
  { id: "trapper_10", killer: "trapper", name: "Iron Teeth", rarity: "UNCOMMON", description: "Trap radius +12%; trap placement +6%.", effects: {"trapRadiusMult": 1.12, "trapPlaceTimeMult": 1.06} },
  { id: "trapper_11", killer: "trapper", name: "Hunter Map", rarity: "UNCOMMON", description: "Aura range +10%; trap arm time +10%.", effects: {"auraRangeBonus": 45, "trapArmSpeed": 0.9} },
  { id: "trapper_12", killer: "trapper", name: "Crushing Plate", rarity: "RARE", description: "Trap pin +0.8s; movement speed -3%.", effects: {"trapPinBonus": 0.8, "moveSpeedMult": 0.97} },
  { id: "trapper_13", killer: "trapper", name: "Quickset Lever", rarity: "RARE", description: "Trap arms 30% faster; cooldown +10%.", effects: {"trapArmSpeed": 1.3, "abilityCooldownMult": 1.1} },
  { id: "trapper_14", killer: "trapper", name: "Wide Jaw", rarity: "RARE", description: "Trap radius +25%; pin duration -0.25s.", effects: {"trapRadiusMult": 1.25, "trapPinBonus": -0.25} },
  { id: "trapper_15", killer: "trapper", name: "Tension Cable", rarity: "RARE", description: "Trap placement 18% faster; carry speed -5%.", effects: {"trapPlaceTimeMult": 0.82, "carrySpeedMult": 0.95} },
  { id: "trapper_16", killer: "trapper", name: "Rustproof Latch", rarity: "VERY RARE", description: "Trap radius +18%; trap arm time -20%.", effects: {"trapRadiusMult": 1.18, "trapArmSpeed": 1.2} },
  { id: "trapper_17", killer: "trapper", name: "Barrel of Nails", rarity: "VERY RARE", description: "Trap pin +1s; attack cooldown +10%.", effects: {"trapPinBonus": 1, "attackCooldown": 1.1} },
  { id: "trapper_18", killer: "trapper", name: "Silent Mechanism", rarity: "VERY RARE", description: "Trap placement +20% faster; clue range -10%.", effects: {"trapPlaceTimeMult": 0.8, "clueRangeMult": 0.9} },
  { id: "trapper_19", killer: "trapper", name: "Bear Grease", rarity: "VERY RARE", description: "Trap arm +35%; movement speed -4%.", effects: {"trapArmSpeed": 1.35, "moveSpeedMult": 0.96} },
  { id: "trapper_20", killer: "trapper", name: "Steel Cable", rarity: "ASHEN", description: "Trap radius +30%; cooldown +12%.", effects: {"trapRadiusMult": 1.3, "abilityCooldownMult": 1.12} },
  { id: "trapper_21", killer: "trapper", name: "Iridescent Jaw", rarity: "IRIDESCENT", description: "Trap radius +40%; pin +0.5s; placement +15% slower.", effects: {"trapRadiusMult": 1.4, "trapPinBonus": 0.5, "trapPlaceTimeMult": 1.15} },
  { id: "trapper_22", killer: "trapper", name: "Crimson Spring", rarity: "IRIDESCENT", description: "Trap arms 50% faster; cooldown +18%.", effects: {"trapArmSpeed": 1.5, "abilityCooldownMult": 1.18} },
  { id: "trapper_23", killer: "trapper", name: "The Last Tooth", rarity: "IRIDESCENT", description: "Trap pin +1.4s; movement speed -7%.", effects: {"trapPinBonus": 1.4, "moveSpeedMult": 0.93} },
  { id: "trapper_24", killer: "trapper", name: "Widowmaker Plate", rarity: "IRIDESCENT", description: "Trap radius +45%; trap placement +12% slower.", effects: {"trapRadiusMult": 1.45, "trapPlaceTimeMult": 1.12} },
  { id: "trapper_25", killer: "trapper", name: "Graveyard Blueprint", rarity: "IRIDESCENT", description: "Aura range +30%; trap arm time +15%.", effects: {"auraRangeBonus": 140, "trapArmSpeed": 0.85} },
  { id: "infector_01", killer: "infector", name: "Spore Capsule", rarity: "ASHEN", description: "Spore stream range +12%, but its tank drains 8% faster. Implant timer +8%; removal time +5%.", effects: {"implantTimerMult": 1.08, "implantRemovalTimeMult": 1.05, "sporeRangeMult": 1.12, "sporeChargeDrainMult": 1.08} },
  { id: "infector_02", killer: "infector", name: "Brittle Tendril", rarity: "ASHEN", description: "Spore spray is 18% wider, but the tank drains 12% faster. Implanted Survivors move 10% slower.", effects: {"implantMoveMult": 0.9, "implantDrainMult": 1.05, "sporeWidthMult": 1.18, "sporeChargeDrainMult": 1.12} },
  { id: "infector_03", killer: "infector", name: "Sterile Clamp", rarity: "ASHEN", description: "Tank recharge is 20% faster, but stream range is 12% shorter. Removal time -15%; aura range +100.", effects: {"implantRemovalTimeMult": 0.85, "implantAuraRangeBonus": 100, "sporeRechargeMult": 0.8, "sporeRangeMult": 0.88} },
  { id: "infector_04", killer: "infector", name: "Nutrient Slurry", rarity: "ASHEN", description: "Infection builds 18% faster, but the tank drains 18% faster. Action impairment +8%; implant duration -5%.", effects: {"implantActionMult": 0.92, "implantTimerMult": 0.95, "sporeInfectionMult": 1.18, "sporeChargeDrainMult": 1.18} },
  { id: "infector_05", killer: "infector", name: "Dormant Husk", rarity: "ASHEN", description: "Stream range +10%, but recharge takes 15% longer. Dormancy lasts 10% longer; implant duration -5%.", effects: {"implantDormancyMult": 1.1, "implantTimerMult": 0.95, "sporeRangeMult": 1.1, "sporeRechargeMult": 1.15} },
  { id: "infector_06", killer: "infector", name: "Pale Brood", rarity: "UNCOMMON", description: "A narrower spray builds infection 15% faster. Implant duration +12%; dormancy +8%.", effects: {"implantTimerMult": 1.12, "implantDormancyMult": 1.08, "sporeWidthMult": 0.88, "sporeInfectionMult": 1.15} },
  { id: "infector_07", killer: "infector", name: "Surgical Thread", rarity: "UNCOMMON", description: "Stream range +18%, but spray width -15%. Removal time -10%; implanted Survivors move 5% slower.", effects: {"implantRemovalTimeMult": 0.9, "implantMoveMult": 0.95, "sporeRangeMult": 1.18, "sporeWidthMult": 0.85} },
  { id: "infector_08", killer: "infector", name: "Pulse Larva", rarity: "UNCOMMON", description: "Spray width +25%, but tank drain +10%. Implant drains 12% faster; aura range +120.", effects: {"implantDrainMult": 1.12, "implantAuraRangeBonus": 120, "sporeWidthMult": 1.25, "sporeChargeDrainMult": 1.1} },
  { id: "infector_09", killer: "infector", name: "Spined Husk", rarity: "UNCOMMON", description: "Infection builds 12% faster, but stream range -10%. Implanted Survivors move 12% slower; removal takes 15% longer.", effects: {"implantMoveMult": 0.88, "implantRemovalTimeMult": 1.15, "sporeInfectionMult": 1.12, "sporeRangeMult": 0.9} },
  { id: "infector_10", killer: "infector", name: "Feral Enzyme", rarity: "UNCOMMON", description: "Tank recharge is 18% faster, but the tank drains 10% faster. Action impairment +8%; dormancy -10%.", effects: {"implantActionMult": 0.92, "implantDormancyMult": 0.9, "sporeRechargeMult": 0.82, "sporeChargeDrainMult": 1.1} },
  { id: "infector_11", killer: "infector", name: "Viral Reservoir", rarity: "RARE", description: "Tank lasts 10% longer, but stream range -10%. Implant duration +18%; drain rate -10%.", effects: {"implantTimerMult": 1.18, "implantDrainMult": 0.9, "sporeChargeDrainMult": 0.9, "sporeRangeMult": 0.9} },
  { id: "infector_12", killer: "infector", name: "Quick-Set Sutures", rarity: "RARE", description: "Tank recharge is 20% faster, but stream range -10%. Removal time -22%; implant duration -8%.", effects: {"implantRemovalTimeMult": 0.78, "implantTimerMult": 0.92, "sporeRechargeMult": 0.8, "sporeRangeMult": 0.9} },
  { id: "infector_13", killer: "infector", name: "Clinging Spores", rarity: "RARE", description: "Spray width +15%, but tank drain +10%. Movement impairment +15%; action impairment +5%.", effects: {"implantMoveMult": 0.85, "implantActionMult": 0.95, "sporeWidthMult": 1.15, "sporeChargeDrainMult": 1.1} },
  { id: "infector_14", killer: "infector", name: "Host Locator", rarity: "RARE", description: "Stream range +15%, but spray width -10%. Aura reveal range +180; implant duration -10%.", effects: {"implantAuraRangeBonus": 180, "implantTimerMult": 0.9, "sporeRangeMult": 1.15, "sporeWidthMult": 0.9} },
  { id: "infector_15", killer: "infector", name: "Long Dormancy", rarity: "RARE", description: "Infection builds 10% faster, but tank recharge takes 15% longer. Dormancy +20%.", effects: {"implantDormancyMult": 1.2, "sporeInfectionMult": 1.1, "sporeRechargeMult": 1.15} },
  { id: "infector_16", killer: "infector", name: "Mature Colony", rarity: "VERY RARE", description: "Corrupt Purge lasts 25% longer, but tank recharge takes 12% longer. Implant duration +25%; removal time +12%.", effects: {"implantTimerMult": 1.25, "implantRemovalTimeMult": 1.12, "sporeCorruptDurationMult": 1.25, "sporeRechargeMult": 1.12} },
  { id: "infector_17", killer: "infector", name: "Black Mycelium", rarity: "VERY RARE", description: "Infection builds 20% faster, but tank drain +15%. Movement impairment +20%; implant drains 15% faster.", effects: {"implantMoveMult": 0.8, "implantDrainMult": 1.15, "sporeInfectionMult": 1.2, "sporeChargeDrainMult": 1.15} },
  { id: "infector_18", killer: "infector", name: "Suture Bloom", rarity: "VERY RARE", description: "Spray width +20%, but stream range -10%. Removal time -30%; actions slowed 10% more.", effects: {"implantRemovalTimeMult": 0.7, "implantActionMult": 0.9, "sporeWidthMult": 1.2, "sporeRangeMult": 0.9} },
  { id: "infector_19", killer: "infector", name: "Parasitic Beacon", rarity: "VERY RARE", description: "Stream range +22%, but tank drain +12%. Aura reveal range +260; movement impairment +8%.", effects: {"implantAuraRangeBonus": 260, "implantMoveMult": 0.92, "sporeRangeMult": 1.22, "sporeChargeDrainMult": 1.12} },
  { id: "infector_20", killer: "infector", name: "Endless Colony", rarity: "VERY RARE", description: "Tank recharge is 25% faster, but stream range -10%. Dormancy +35%; implant duration -10%.", effects: {"implantDormancyMult": 1.35, "implantTimerMult": 0.9, "sporeRechargeMult": 0.75, "sporeRangeMult": 0.9} },
  { id: "infector_21", killer: "infector", name: "Iridescent Spore", rarity: "IRIDESCENT", description: "Infection builds 25% faster, but tank drain +20%. Implant duration +35%; dormancy +25%.", effects: {"implantTimerMult": 1.35, "implantDormancyMult": 1.25, "sporeInfectionMult": 1.25, "sporeChargeDrainMult": 1.2} },
  { id: "infector_22", killer: "infector", name: "Hostile Tendril", rarity: "IRIDESCENT", description: "Spray width +30%, but stream range -20%. Movement impairment +28%; removal time +30%.", effects: {"implantMoveMult": 0.72, "implantRemovalTimeMult": 1.3, "sporeWidthMult": 1.3, "sporeRangeMult": 0.8} },
  { id: "infector_23", killer: "infector", name: "All-Seeing Mycelium", rarity: "IRIDESCENT", description: "Stream range +25%, but tank recharge takes 15% longer. Aura reveal range +360; implant drains 20% faster.", effects: {"implantAuraRangeBonus": 360, "implantDrainMult": 1.2, "sporeRangeMult": 1.25, "sporeRechargeMult": 1.15} },
  { id: "infector_24", killer: "infector", name: "Perfected Parasite", rarity: "IRIDESCENT", description: "Infection builds 30% faster, but tank drain +25%. Actions slowed 25% more; implant duration -15%.", effects: {"implantActionMult": 0.75, "implantTimerMult": 0.85, "sporeInfectionMult": 1.3, "sporeChargeDrainMult": 1.25} },
  { id: "infector_25", killer: "infector", name: "The First Bloom", rarity: "IRIDESCENT", description: "Spray width +15%, but tank recharge takes 12% longer. Implant duration +20%; removal time +15%; dormancy +15%.", effects: {"implantTimerMult": 1.2, "implantRemovalTimeMult": 1.15, "implantDormancyMult": 1.15, "sporeWidthMult": 1.15, "sporeRechargeMult": 1.12} },
];

// Killer add-ons may modify only the selected Killer's power, never basic movement,
// basic attacks, carry speed, tracking, or general interaction speed.
for (const addon of KILLER_ADDONS) {
  const e = addon.effects || {};
  if (addon.killer === "infector" && e.implantDormancyMult !== undefined) {
    e.sporeDecayDelayMult = e.implantDormancyMult;
    delete e.implantDormancyMult;
  }
}

function describeKillerAddon(addon) {
  const e = addon.effects || {};
  const lines = [];
  const amount = (v) => `${Math.round(Math.abs(v - 1) * 100)}%`;
  const speed = (v, subject) => lines.push(`${subject} is ${v >= 1 ? "increased" : "reduced"} by ${amount(v)}.`);
  const duration = (v, subject) => lines.push(`${subject} is ${v <= 1 ? "reduced" : "increased"} by ${amount(v)}.`);
  const range = (v, subject) => lines.push(`${subject} is ${v >= 1 ? "increased" : "reduced"} by ${amount(v)}.`);
  if (e.abilityRangeMult !== undefined) range(e.abilityRangeMult, "Lunge range");
  if (e.abilitySpeedMult !== undefined) speed(e.abilitySpeedMult, addon.killer === "infector" ? "Spore projectile speed" : "Lunge speed");
  if (e.abilityDurationMult !== undefined) duration(e.abilityDurationMult, addon.killer === "infector" ? "Spore cloud duration" : "Lunge duration");
  if (e.abilityCooldownMult !== undefined) duration(e.abilityCooldownMult, "Power cooldown");
  if (e.attackCooldown !== undefined) duration(e.attackCooldown, "Basic Attack recovery time");
  if (e.attackWindupMult !== undefined) duration(e.attackWindupMult, "Basic Attack wind-up time");
  if (e.moveSpeedMult !== undefined) speed(e.moveSpeedMult, "Movement speed");
  if (e.chaseSpeed !== undefined) speed(e.chaseSpeed, "Movement speed while chasing");
  if (e.auraRangeBonus !== undefined) lines.push(`Aura-reading range is increased by ${e.auraRangeBonus} units.`);
  if (e.auraRangeMult !== undefined) range(e.auraRangeMult, "Aura-reading range");
  if (e.clueRangeMult !== undefined) range(e.clueRangeMult, "Sound clue detection range");
  if (e.palletBreakSpeed !== undefined) speed(e.palletBreakSpeed, "Pallet-breaking speed");
  if (e.carrySpeedMult !== undefined) speed(e.carrySpeedMult, "Carry movement speed");
  if (e.trapPinBonus !== undefined) lines.push(`Trap pin duration is ${e.trapPinBonus >= 0 ? "increased" : "reduced"} by ${Math.abs(e.trapPinBonus).toFixed(2)} seconds.`);
  if (e.trapArmSpeed !== undefined) speed(e.trapArmSpeed, "Trap arming speed");
  if (e.trapRadiusMult !== undefined) range(e.trapRadiusMult, "Trap trigger radius");
  if (e.trapPlaceTimeMult !== undefined) duration(e.trapPlaceTimeMult, "Trap placement time");
  if (e.implantTimerMult !== undefined) lines.push(`Implant timer duration is ${e.implantTimerMult >= 1 ? "increased" : "reduced"} by ${amount(e.implantTimerMult)}.`);
  if (e.implantMoveMult !== undefined) speed(e.implantMoveMult, "Movement speed while implanted");
  if (e.implantActionMult !== undefined) speed(e.implantActionMult, "Action speed while implanted");
  if (e.implantRemovalTimeMult !== undefined) duration(e.implantRemovalTimeMult, "Implant station search time");
  if (e.implantAuraRangeBonus !== undefined) lines.push(`Aura-reading range for implanted Survivors is increased by ${e.implantAuraRangeBonus} units.`);
  if (e.sporeInfectionMult !== undefined) speed(e.sporeInfectionMult, "Infection gained from each spore hit");
  if (e.sporeRangeMult !== undefined) range(e.sporeRangeMult, "Spore stream range");
  if (e.sporeWidthMult !== undefined) range(e.sporeWidthMult, "Spore spray width");
  if (e.sporeChargeDrainMult !== undefined) duration(e.sporeChargeDrainMult, "Spore tank drain rate");
  if (e.sporeRechargeMult !== undefined) duration(e.sporeRechargeMult, "Spore tank recharge time");
  if (e.sporeCorruptDurationMult !== undefined) duration(e.sporeCorruptDurationMult, "Corrupt Purge duration");
  if (e.sporeDecayMult !== undefined) speed(e.sporeDecayMult, "Infection decay rate");
  if (e.sporeDecayDelayMult !== undefined) duration(e.sporeDecayDelayMult, "Delay before infection starts fading");
  if (e.sporeProjectileSpeedMult !== undefined) speed(e.sporeProjectileSpeedMult, "Spore projectile speed");
  if (e.sporeProjectileLifeMult !== undefined) duration(e.sporeProjectileLifeMult, "Spore projectile travel time");
  return lines.length ? lines.map((line) => `• ${line}`).join("\n") : "This Add-on's effect is not currently active in gameplay.";
}
for (const addon of KILLER_ADDONS) {
  addon.description = describeKillerAddon(addon);
  addon.implemented = !addon.description.includes("not currently active");
}

const PERK_ICON_GLYPHS = Array.from(new Set(Array.from("✦✧❖◆◇⬟⬢◈◉◎◌◍◐◑◒◓◔◕☼☾☽⚝⚙⚒⚔⚡☄♜♞♟♠♣♥♦♨♧♤♢♩♪♫♬⚑⚐⚒⚓⚖⚗⚘⚛⚜⚝⚕⚙⚡⚒⚔⚰⚱⚲⚳⚴⚵⚶⚷⚸⚹⚺⚻⚼⚿⛁⛃⛊⛋⛏⛓⛨⛭⛯⛶⛬⛿☣☢☠☤☥☧☩☫☬☭☮☯☸♁♆♇♅♄♃♉♊♋♌♍♎♏♐♑♒♓")));
[...SURVIVOR_PERKS, ...KILLER_PERKS].forEach((perk, index) => { perk.icon = PERK_ICON_GLYPHS[index] || `✦${index + 1}`; perk.sourceIcon = perk.icon; });

function normalizeEffectBullets(item) {
  if (!item?.description) return;
  item.description = item.description.split("\n").flatMap((line) =>
    line.split(/(?<=[.!?])\s+(?=[A-Z•])/).map((part) => {
      const clean = part.trim();
      if (!clean || clean.startsWith("•")) return clean;
      return "• " + clean;
    })
  ).join("\n");
}
[...SURVIVOR_PERKS, ...KILLER_PERKS, ...ADDON_CATALOGUE, ...KILLER_ADDONS].forEach(normalizeEffectBullets);
export const ALL_PERKS = [...SURVIVOR_PERKS, ...KILLER_PERKS];

// Dead by Daylight reference effects, using Tier III values where applicable.
// Perks are only marked implemented when Nightfall currently reproduces the core effect.
// Unsupported DBD effects remain visible with accurate descriptions rather than a misleading substitute.
const DBD_SURVIVOR_REFERENCE = {
  adrenaline_rush: { name: "Adrenaline", description: "When the Exit Gates are powered, heal one Health State and gain 50% Haste for 4 seconds. This can activate while Exhausted; it then causes Exhausted for 40 seconds.", implemented: true, effects: { endgameHaste: 1.5, endgameHasteTime: 4 } },
  sprint_burst: { description: "When you start running, gain 50% Haste for up to 2 seconds. Then become Exhausted for 40 seconds. Sprint Burst cannot be used while Exhausted.", implemented: true, effects: { chaseHaste: 1.5, chaseHasteTime: 2, chaseCooldown: 40 } },
  lithe: { description: "After performing a rushed vault, gain 50% Haste for 3 seconds. Then become Exhausted for 40 seconds. Lithe cannot be used while Exhausted.", implemented: true, effects: { postVaultHaste: 1.5, postVaultHasteTime: 3, postVaultCooldown: 40, exhaustOnVault: true } },
  dead_hard: { description: "After being unhooked, while injured and running, activate the ability to gain Endurance for 0.5 seconds. Then become Exhausted for 40 seconds.", implemented: true, effects: { deadHard: true } },
  hyperfocus: { description: "Great Skill Checks while repairing or healing grant up to 6 tokens. Each token increases Skill Check frequency and needle speed by 4%, and increases Great Skill Check bonus progress by 30% of its base value. Tokens are lost after a Good or failed check, or when the action ends.", implemented: true, effects: { hyperfocus: true } },
  technician: { description: "A failed Generator Skill Check creates no Loud Noise Notification, but causes 50% more Generator regression.", implemented: true, effects: { silentSkillFail: true, skillFailPenaltyMult: 1.5 } },
  second_wind: { description: "After you finish healing another Survivor, Second Wind activates. After you are unhooked, you become Broken; after 20 seconds, you automatically heal one Health State. The effect is cancelled if you are put into the Dying State first.", implemented: true, effects: { secondWind: true } },
  windows_opp: { description: "Reveal the Auras of Pallets and Windows within 24 metres. Vault Windows 10% faster. After vaulting a Window, the perk has a 30-second cooldown.", implemented: true, effects: { showPalletAuras: true, showWindowAuras: true, palletAuraRange: 24 * 28, windowAuraRange: 24 * 28, vaultSpeed: 1.1, windowVaultCooldown: 30 } },
  empathy: { description: "Reveal the Auras of injured and dying Survivors within 128 metres.", implemented: true, effects: { injuredSurvivorAuraRange: 128 * 28 } },
  spine_chill: { description: "When the Killer looks at you from within 40 metres, receive a warning and vault 10% faster for 12 seconds. Then the perk has a 30-second cooldown. Scream suppression is not modeled.", implemented: true, effects: { spineChill: true }, implementationNote: "Directional warning and the timed vault bonus are active. Scream suppression is not modeled." },
  shadowborn: { description: "Widens the top-down camera view by 15% to show more of the surrounding area.", implemented: true, effects: { visionRangeMult: 1.15 }, implementationNote: "Nightfall uses a top-down camera, so this uses a wider-view equivalent rather than a perspective Field of View slider." },
  saboteur: { description: "While the Killer is carrying a Survivor, reveal Hook Auras within 56 metres of the carried Survivor. Sabotage Hooks 50% faster without a Toolbox. The action has a 90-second cooldown.", implemented: true, effects: { saboteur: true }, implementationNote: "Hook aura reveal while the Killer carries a Survivor, 50% faster sabotage, and the 90-second cooldown are active." },
  wiretap: { description: "After completing 50% worth of Generator repairs, use your ability near a Generator to install a Wiretap. For 120 seconds, Survivors within 14 metres of that Generator see the Killer's Aura. The Killer can disable it by damaging the Generator.", implemented: true, effects: { wiretap: true }, implementationNote: "Repair-charge tracking, timed Generator installation, local Killer Aura reveal, and disable-on-kick are active." },
  blood_pact: { description: "When you or the Obsession is injured, you see each other's Auras. Healing one another grants both of you 7% Haste while you remain within 16 metres. If you are the Obsession and are hooked, another Survivor becomes the Obsession.", implemented: true, effects: { bloodPact: true }, implementationNote: "Obsession assignment/transfer, conditional Auras, and proximity Haste are active." },
  kindred: { description: "While you are hooked, all Survivors see one another's Auras; they also see the Killer's Aura when the Killer is within 16 metres of you. While another Survivor is hooked, you see the other Survivors' Auras and the Killer's Aura within 16 metres of the hooked Survivor.", implemented: true, effects: { kindred: true } },
  borrowed_time: { description: "Survivors you unhook retain their Endurance for an additional 10 seconds and their Haste for an additional 10 seconds.", implemented: true, effects: { unhookEnduranceTime: 10, unhookHaste: 1.1, unhookHasteTime: 10 } },
  wells_make_it: { description: "After unhooking a Survivor, your altruistic healing speed is increased by 100% for 90 seconds.", implemented: true, effects: { wellMakeIt: true } },
  hope: { description: "When the Exit Gates are powered, gain 9% Haste for the remainder of the Trial.", implemented: true, effects: { endgameRunSpeed: 1.09 } },
  wake_up: { description: "After all Generators are completed, reveal Exit Gate Switch Auras. Open Exit Gates 10% faster, plus 20% faster for each other living Survivor.", implemented: true, effects: { wakeUp: true, showGateAuras: true } },
  low_profile: { description: "When you are the last Survivor remaining, suppress your Scratch Marks, Pools of Blood, and Grunts of Pain for 90 seconds.", implemented: true, effects: { lowProfile: true }, implementationNote: "Scratch Marks and Blood Pools are generated as Killer-visible trails and hidden for 90 seconds when you are the last Survivor. Grunts are represented by tracking-noise clues rather than a dedicated audio cue." },
  overcome: { description: "When you lose a Health State from full health, extend the resulting sprint burst by 2 seconds. Then become Exhausted for 40 seconds.", implemented: true, effects: { overcome: true } },
  fixated: { description: "Increase your Walking speed by 20% and gain the ability to see your own Scratch Marks.", implemented: true, effects: { walkSpeed: 1.2 }, implementationNote: "The 20% walking-speed bonus is active. Personal Scratch Mark visualization is not modeled." },
  streetwise: { description: "Reduce Item consumption by 25% for yourself and Survivors within 8 metres.", implemented: true, effects: { streetwise: true }, implementationNote: "Reduces Med-Kit and Toolbox charge consumption by 25% for you and nearby Survivors carrying an Item." },
  unbreakable: { description: "Recover from the Dying State 35% faster. Once per Trial, you can fully recover from the Dying State without help.", implemented: true, effects: { selfRecoverSpeed: 1.35, unbreakable: true } },
  resilience: { description: "While injured, increase healing, repairing, unhooking, vaulting, gate-opening, chest-searching, and totem interaction speeds by 9%.", implemented: true, effects: { resilience: true } },
  deliverance: { description: "After safely unhooking another Survivor, gain one guaranteed successful Self-Unhook during your first Hook Stage. You then suffer Broken for 120 seconds.", implemented: true, effects: { deliverance: true } },
  botany_knowledge: { description: "Increase healing speed when healing another Survivor by 50%, but reduce Med-Kit efficiency by 20%.", implemented: true, effects: { healSpeed: 1.5 }, implementationNote: "The 50% altruistic-healing bonus is active. Med-Kit efficiency has no effect because Nightfall does not currently model Med-Kits." },
  clairvoyance: { description: "After cleansing a Totem, activate Clairvoyance to reveal Generator, Exit Gate, and Hatch Auras within 64 metres. Chest auras are not modeled.", implemented: true, effects: { clairvoyance: true }, implementationNote: "Totem cleansing unlocks the ability; Generator, Exit Gate, and Hatch Aura reveals are active. Chests are not modeled." },
  made_for_this: { description: "While injured, gain 3% Haste while running. After completing a healing action on another Survivor, gain Endurance for 10 seconds.", implemented: true, effects: { injuredHaste: 1.03, enduranceOnAltruisticHeal: true } },
  no_mither: { description: "Start the Trial injured, suppress Pools of Blood, reduce Grunts of Pain by 75%, and recover from the Dying State without help. You remain injured for the entire Trial.", implemented: true, effects: { noMither: true }, implementationNote: "Starting injured, preventing healing, self-recovery, Blood Pool suppression, and 75% reduced tracking-noise range are active." },
  buckle_up: { description: "While healing a dying Survivor, reveal the Killer's Aura to both of you. After completing the revive, the rescued Survivor gains 50% Haste for 5 seconds. Scratch Mark suppression is not modeled.", implemented: true, effects: { buckleUp: true }, implementationNote: "Aura sharing during a revive and the 5-second Haste are active. Scratch Mark suppression is not modeled." },
  fast_track: { description: "Whenever another Survivor is hooked, gain a token, up to 7. After hitting a Great Skill Check while repairing, consume all tokens to gain 1% bonus Generator progress per token.", implemented: true, effects: { fastTrack: true } },
};

for (const [id, reference] of Object.entries(DBD_SURVIVOR_REFERENCE)) {
  const perk = ALL_PERKS.find((item) => item.id === id);
  if (!perk) continue;
  if (reference.name) perk.name = reference.name;
  perk.description = reference.description;
  perk.effects = reference.effects || {};
  perk.implemented = reference.implemented;
  perk.implementationNote = reference.implementationNote || null;
}

const DBD_KILLER_REFERENCE = {
  deadlock: { description: "Whenever a Generator is completed, the most-progressed remaining Generator is blocked for 25 seconds.", implemented: true, effects: { deadlockDuration: 25 } },
  brutal_strength: { description: "Break Pallets and Breakable Walls, and damage Generators, 20% faster.", implemented: true, effects: { palletBreakSpeed: 1.2 } },
  enduring: { description: "Reduce the duration of Pallet stuns by 50%.", implemented: true, effects: { stunResist: 0.5 } },
  whispers: { description: "Receive an audio and visual notification whenever a Survivor is within 32 metres. Whispers does not reveal Survivor Auras.", implemented: true, effects: { whispers: true } },
  relentless: { description: "Recover from missed Basic Attacks 40% faster and from successful Basic Attacks 10% faster.", implemented: true, effects: { attackRecoveryHit: 0.9, attackRecoveryMiss: 0.6 } },
  ruin: { description: "A Hex that causes all Generators not currently being repaired to regress automatically at 150% of the normal regression rate. Its effect ends when its Hex Totem is cleansed.", implemented: true, effects: { hexRuin: true }, implementationNote: "Automatic 150% regression is active and ends when the Hex Totem is cleansed." },
  hex_ruin: { description: "A Hex that causes all Generators not currently being repaired to regress automatically at 150% of the normal regression rate. Its effect ends when its Hex Totem is cleansed.", implemented: true, effects: { hexRuin: true }, implementationNote: "Automatic 150% regression is active and ends when the Hex Totem is cleansed." },
  hex_noed: { name: "Hex: No One Escapes Death", description: "When the Exit Gates are powered, if a Dull Totem remains, it becomes a Hex Totem. Survivors become Exposed and you gain 4% Haste until it is cleansed.", implemented: true, effects: { noed: true }, implementationNote: "No One Escapes Death activates only if a Dull Totem remains; cleansing that Totem removes its Haste and Exposed effects." },
  overwhelming: { name: "Overwhelming Presence", description: "Survivors within your Terror Radius consume Item charges 100% faster.", implemented: true, effects: { overwhelming: true }, implementationNote: "Survivors within the Killer's 32-metre Terror Radius consume Med-Kit and Toolbox charges at 200% of their normal rate." },
  unnerving: { name: "Unnerving Presence", description: "While Survivors are within your Terror Radius, Skill Checks occur 10% more often and their success zones are reduced by 60%.", implemented: true, effects: { unnervingPresence: true } },
  thanatophobia: { description: "For each injured, dying, or hooked Survivor, all Survivors repair, heal, and sabotage 3% slower, up to 12%.", implemented: true, effects: { thanatophobia: true } },
  nurses_calling: { name: "A Nurse's Calling", description: "Reveal the Auras of Survivors who are healing or being healed within 32 metres.", implemented: true, effects: { healingAuraRange: 32 * 28 } },
  play_food: { name: "Play With Your Food", description: "Losing the Obsession in a chase grants a token, up to 3. Each token grants 5% Haste. Performing a Basic or Special Attack consumes one token.", implemented: true, effects: { playWithFood: true }, implementationNote: "Obsession chase-loss tokens work for player-controlled and AI Killers; Basic/Lunge attack consumption is active. Other killer power attacks do not consume tokens." },
  fire_up: { description: "Gain one token whenever a Generator is completed, up to 5. Each token increases your Pallet and Breakable Wall breaking, Generator damaging, Survivor pickup/drop, and Window vaulting speeds by 8%.", implemented: true, effects: { fireUp: true } },
  hex_devour: { description: "A Hex that gains a token whenever a Survivor is unhooked at least 24 metres away. At 2 tokens, gain 5% Haste for 10 seconds after hooking a Survivor; at 3 tokens, all Survivors become Exposed. Mori is not modeled. Effects end when its Hex Totem is cleansed.", implemented: true, effects: { devourHope: true }, implementationNote: "Distance-based tokens, 5% post-hook Haste, and Exposed at 3 tokens are active. The Mori interaction is not modeled." },
  corrupt: { description: "At the start of the Trial, the three Generators farthest from you are blocked for 120 seconds. The effect ends early when the first Survivor enters the Dying State.", implemented: true, effects: { corruptBlock: true } },
  save_best: { name: "Save the Best for Last", description: "Gain a token when a Basic Attack hits a Survivor other than the Obsession, up to 8. Each token reduces successful Basic Attack recovery by 5%. Hitting the Obsession removes 2 tokens.", implemented: true, effects: { saveBest: true }, implementationNote: "Obsession-aware Basic Attack tokens and successful-hit recovery reduction are active." },
  merciless_storm: { description: "When a Generator reaches 90% progress, Survivors repairing it face continuous Skill Checks. Missing one blocks that Generator for 20 seconds.", implemented: true, effects: { mercilessStorm: true } },
  rancor: { description: "Whenever a Generator is completed, reveal all Survivors' Auras to you and your Aura to the Obsession for 3 seconds. When the Exit Gates are powered, the Obsession becomes Exposed. The Mori interaction is not modeled.", implemented: true, effects: { rancor: true }, implementationNote: "Generator-completion Aura reveals and endgame Exposed are active. The Mori interaction is not modeled." },
  gearhead: { description: "After a Survivor loses a Health State, Gearhead activates for 30 seconds. When a Survivor hits a Great Skill Check while repairing, that Generator's Aura is revealed to you.", implemented: true, effects: { gearhead: true } },
  iron_grip: { description: "While carrying a Survivor, reduce the effectiveness of their wiggle struggle by 75% and increase the time they need to escape your grasp by 12%.", implemented: true, effects: { wiggleStrengthMult: 0.25, carryEscapeTimeMult: 1.12 } },
  no_way_out: { description: "Gain one token the first time you hook each Survivor. After the Exit Gates are powered, the first time a Survivor interacts with an Exit Gate switch, the Entity blocks both gates for 12 seconds plus 12 seconds per token, up to 60 seconds.", implemented: true, effects: { noWayOut: true } },
};

for (const [id, reference] of Object.entries(DBD_KILLER_REFERENCE)) {
  const perk = ALL_PERKS.find((item) => item.id === id);
  if (!perk) continue;
  if (reference.name) perk.name = reference.name;
  perk.description = reference.description;
  perk.effects = reference.effects || {};
  perk.implemented = reference.implemented;
  perk.implementationNote = reference.implementationNote || null;
}


const SURVIVOR_ADDON_EFFECT_FLAGS = {
  scraps_wire: { bonusSkillZone: 1.5 }, clean_cloth: { selfHealSpeed: 1.15 },
  rusted_key: { firstGenBonus: 25 }, map_fragment: { showPalletAuras: true, showHookAuras: true, nearestGeneratorAura: true },
  styptic: { avoidHitChance: 0.15 }, syringe: { selfHealSpeed: 1.5 }, firecracker: { palletStunBonus: 2 },
  broken_compass: { survivorAuraRange: 400 }, stress_pill: { selfRecoverSpeed: 1.15 },
  field_dressing: { selfHealSpeed: 1.15, repairSpeed: 0.96 }, signal_thread: { survivorAuraRange: 280 },
  pocket_compass: { showPalletAuras: true, nearestGeneratorAura: true }, tuned_coil: { skillZone: 1.18, skillSweepSpeed: 1.08 },
  reinforced_boots: { runSpeed: 1.03, vaultSpeed: 0.95 }, quick_patch: { repairSpeed: 1.08, skillFailPenaltyMult: 1.15 },
  medic_wrap: { healSpeed: 1.15, selfHealSpeed: 1.05 }, spare_cell: { firstGenBonus: 8, skillBonus: 1 },
  chalk_marks: { showPalletAuras: true }, silent_solder: { silentSkillFail: true, repairSpeed: 0.95 },
  worn_leather: { runSpeed: 1.08 }, polished_lens: { skillSweepSpeed: 0.85 }, gauze: { selfHealSpeed: 1.25 },
  cracked_watch: { skillFailPenaltyMult: 0.95 }, greased_gears: { skillBonus: 2 },
  spring_insert: { chaseCooldown: -3 }, lucky_coin: { avoidHitChance: 0.2 },
};
for (const addon of ADDON_CATALOGUE) addon.effects = SURVIVOR_ADDON_EFFECT_FLAGS[addon.id] || {};

// Surface exact-effect duplicates as explicit similarity groups for the loadout UI/audit.
function buildSimilarityFlags(items) {
  const effectSets = items.map((item) => ({ item, keys: new Set(Object.keys(item.effects || {})) }));
  for (const current of effectSets) {
    const matches = effectSets.filter((candidate) => {
      if (candidate.item.id === current.item.id || !candidate.keys.size || !current.keys.size) return false;
      const overlap = [...current.keys].filter((key) => candidate.keys.has(key)).length;
      const score = overlap / new Set([...current.keys, ...candidate.keys]).size;
      return score >= 0.6;
    }).map((candidate) => ({
      id: candidate.item.id,
      score: Number(([...current.keys].filter((key) => candidate.keys.has(key)).length / new Set([...current.keys, ...candidate.keys]).size).toFixed(2)),
    }));
    current.item.similarityScores = matches;
    current.item.similarPerksOrAddons = matches.map((match) => match.id);
    current.item.hasSimilarEffect = matches.length > 0;
  }
}
buildSimilarityFlags(SURVIVOR_PERKS);
buildSimilarityFlags(KILLER_PERKS);
buildSimilarityFlags(ADDON_CATALOGUE);
buildSimilarityFlags(KILLER_ADDONS);

export function emptyModifiers() {
  return {
    // survivor
    repairSpeed: 1,
    skillZone: 1,
    healSpeed: 1,
    selfHealSpeed: 1,
    reviveSpeed: 1,
    vaultSpeed: 1,
    palletStunBonus: 0,
    postVaultHaste: 0,
    postVaultHasteTime: 0,
    exhaustOnVault: false,
    runSpeed: 1,
    walkSpeed: 1,
    injuredRunSpeed: 1,
    injuredHaste: 1,
    selfRecoverSpeed: 1,
    rescueSpeed: 1,
    // killer
    palletBreakSpeed: 1,
    stunResist: 0,
    attackCooldown: 1,
    attackRecoveryHit: 1,
    attackRecoveryMiss: 1,
    clueRange: 1,
    auraRange: 0,
    passiveRegression: 0,
    kickDamage: 0,
    silentSkillFail: false,
    skillFailPenaltyMult: 1,
    skillZonePressure: 1,
    skillSweepSpeed: 1,
    bonusSkillZone: 1,
    bonusSkillProgress: 0,
    skillBonus: 0,
    chaseHaste: 0,
    chaseHasteTime: 0,
    chaseCooldown: 0,
    endgameHaste: 0,
    endgameHasteTime: 0,
    outsideTerrorSpeed: 1,
    endgameRunSpeed: 1,
    extraHit: false,
    crawlSpeed: 1,
    bleedoutDurationMult: 1,
    unbreakable: false,
    selfUnhookGuaranteed: false,
    deliverance: false,
    secondWind: false,
    hyperfocus: false,
    fastTrack: false,
    deadHard: false,
    overcome: false,
    enduranceOnAltruisticHeal: false,
    resilience: false,
    wellMakeIt: false,
    rescueHaste: 1,
    rescueHasteTime: 0,
    allActionSpeed: 1,
    gateSpeed: 1,
    carrySpeedMult: 1,
    endgameSpeed: 1,
    endgameExposed: false,
    speedPerGen: 0,
    speedPerHook: 0,
    endgameAuraRange: 0,
    resetGenOnHit: false,
    genHitPenalty: 0,
    oneHitDown: false,
    gateSlow: 1,
    corruptBlock: false,
    fireUp: false,
    whispers: false,
    unnervingPresence: false,
    thanatophobia: false,
    mercilessStorm: false,
    gearhead: false,
    noWayOut: false,
    wiggleStrengthMult: 1,
    carryEscapeTimeMult: 1,
    deadlockDuration: 0,
    trackHealing: false,
    skillFailSpeedBoost: 1,
    postVaultCooldown: 0,
    avoidHitChance: 0,
    quietFootsteps: false,
    survivorAuraRange: 0,
    showPalletAuras: false,
    showWindowAuras: false,
    showGateAuras: false,
    showHookAuras: false,
    palletAuraRange: 0,
    windowAuraRange: 0,
    injuredSurvivorAuraRange: 0,
    healingAuraRange: 0,
    kindred: false,
    buckleUp: false,
    noMither: false,
    bloodPact: false,
    saveBest: false,
    playWithFood: false,
    rancor: false,
    rancorEndgameExposed: false,
    hexRuin: false,
    noed: false,
    devourHope: false,
    clairvoyance: false,
    lowProfile: false,
    streetwise: false,
    overwhelming: false,
    spineChill: false,
    saboteur: false,
    wiretap: false,
    wakeUp: false,
    windowVaultCooldown: 0,
    showStartedGenerators: false,
    nearestGeneratorAura: false,
    firstGenBonus: 0,
    visionRangeMult: 1,
    injuredVisionMult: 1,
    unhookProtectionTime: 0,
    unhookEnduranceTime: 0,
    unhookHaste: 1,
    unhookHasteTime: 0,
    chaseSpeed: 1, moveSpeedMult: 1, abilityRangeMult: 1, abilityCooldownMult: 1, abilityDurationMult: 1, abilitySpeedMult: 1, trapPinBonus: 0, trapArmSpeed: 1, trapRadiusMult: 1, trapPlaceTimeMult: 1, auraRangeBonus: 0, auraRangeMult: 1, attackWindupMult: 1, implantTimerMult: 1, implantMoveMult: 1, implantActionMult: 1, implantRemovalTimeMult: 1, implantDormancyMult: 1, implantDrainMult: 1, implantAuraRangeBonus: 0, sporeInfectionMult: 1, sporeDecayMult: 1, sporeDecayDelayMult: 1, sporeProjectileSpeedMult: 1, sporeProjectileLifeMult: 1, sporeRangeMult: 1, sporeWidthMult: 1, sporeChargeDrainMult: 1, sporeRechargeMult: 1, sporeCorruptDurationMult: 1,
  };
}

export function computeModifiers(perkIds, addonIds = []) {
  const mods = emptyModifiers();
  for (const id of perkIds || []) {
    const perk = ALL_PERKS.find((p) => p.id === id);
    if (!perk) continue;
    const e = perk.effects || {};
    mods.repairSpeed *= e.repairSpeed ?? 1;
    mods.skillZone *= e.skillZone ?? 1;
    mods.healSpeed *= e.healSpeed ?? 1;
    mods.selfHealSpeed *= e.selfHealSpeed ?? 1;
    mods.reviveSpeed *= e.reviveSpeed ?? 1;
    mods.vaultSpeed *= e.vaultSpeed ?? 1;
    mods.palletStunBonus += e.palletStunBonus ?? 0;
    if (e.postVaultHaste) {
      mods.postVaultHaste = Math.max(mods.postVaultHaste, e.postVaultHaste);
      mods.postVaultHasteTime = Math.max(mods.postVaultHasteTime, e.postVaultHasteTime ?? 0);
      mods.exhaustOnVault = mods.exhaustOnVault || !!e.exhaustOnVault;
    }
    mods.runSpeed *= e.runSpeed ?? 1;
    mods.walkSpeed *= e.walkSpeed ?? 1;
    mods.injuredRunSpeed *= e.injuredRunSpeed ?? 1;
    mods.injuredHaste = Math.max(mods.injuredHaste, e.injuredHaste ?? 1);
    mods.deadHard = mods.deadHard || !!e.deadHard;
    mods.buckleUp = mods.buckleUp || !!e.buckleUp;
    mods.noMither = mods.noMither || !!e.noMither;
    mods.bloodPact = mods.bloodPact || !!e.bloodPact;
    mods.saveBest = mods.saveBest || !!e.saveBest;
    mods.playWithFood = mods.playWithFood || !!e.playWithFood;
    mods.rancor = mods.rancor || !!e.rancor;
    mods.rancorEndgameExposed = mods.rancorEndgameExposed || !!e.rancorEndgameExposed;
    mods.hexRuin = mods.hexRuin || !!e.hexRuin;
    mods.noed = mods.noed || !!e.noed;
    mods.devourHope = mods.devourHope || !!e.devourHope;
    mods.clairvoyance = mods.clairvoyance || !!e.clairvoyance;
    mods.lowProfile = mods.lowProfile || !!e.lowProfile;
    mods.streetwise = mods.streetwise || !!e.streetwise;
    mods.overwhelming = mods.overwhelming || !!e.overwhelming;
    mods.spineChill = mods.spineChill || !!e.spineChill;
    mods.saboteur = mods.saboteur || !!e.saboteur;
    mods.wiretap = mods.wiretap || !!e.wiretap;
    mods.overcome = mods.overcome || !!e.overcome;
    mods.hyperfocus = mods.hyperfocus || !!e.hyperfocus;
    mods.fastTrack = mods.fastTrack || !!e.fastTrack;
    mods.secondWind = mods.secondWind || !!e.secondWind;
    mods.deliverance = mods.deliverance || !!e.deliverance;
    mods.enduranceOnAltruisticHeal = mods.enduranceOnAltruisticHeal || !!e.enduranceOnAltruisticHeal;
    mods.selfRecoverSpeed *= e.selfRecoverSpeed ?? 1;
    mods.rescueSpeed *= e.rescueSpeed ?? 1;
    mods.palletBreakSpeed *= e.palletBreakSpeed ?? 1;
    mods.stunResist = Math.min(0.8, mods.stunResist + (e.stunResist ?? 0));
    mods.attackCooldown *= e.attackCooldown ?? 1;
    mods.attackRecoveryHit *= e.attackRecoveryHit ?? 1;
    mods.attackRecoveryMiss *= e.attackRecoveryMiss ?? 1;
    mods.whispers = mods.whispers || !!e.whispers;
    mods.unnervingPresence = mods.unnervingPresence || !!e.unnervingPresence;
    mods.thanatophobia = mods.thanatophobia || !!e.thanatophobia;
    mods.mercilessStorm = mods.mercilessStorm || !!e.mercilessStorm;
    mods.gearhead = mods.gearhead || !!e.gearhead;
    mods.noWayOut = mods.noWayOut || !!e.noWayOut;
    mods.fireUp = mods.fireUp || !!e.fireUp;
    mods.wiggleStrengthMult *= e.wiggleStrengthMult ?? 1;
    mods.carryEscapeTimeMult *= e.carryEscapeTimeMult ?? 1;
    mods.chaseSpeed *= e.chaseSpeed ?? 1;
    mods.clueRange *= (e.clueRange ?? 1) * (e.clueRangeMult ?? 1);
    mods.auraRange = Math.max(mods.auraRange, e.auraRange ?? 0);
    mods.passiveRegression += e.passiveRegression ?? 0;
    mods.kickDamage += e.kickDamage ?? 0;
    mods.silentSkillFail = mods.silentSkillFail || !!e.silentSkillFail;
    mods.skillFailPenaltyMult *= e.skillFailPenaltyMult ?? 1;
    mods.skillZonePressure *= e.skillZonePressure ?? 1;
    mods.skillSweepSpeed *= e.skillSweepSpeed ?? 1;
    mods.silentSkillFail = mods.silentSkillFail || !!e.silentSkillFail;
    mods.repairSpeed *= e.repairSpeed ?? 1;
    mods.healSpeed *= e.healSpeed ?? 1;
    mods.vaultSpeed *= e.vaultSpeed ?? 1;
    mods.bonusSkillZone *= e.bonusSkillZone ?? 1;
    mods.bonusSkillProgress += e.bonusSkillProgress ?? 0;
    mods.skillBonus += e.skillBonus ?? 0;
    if (e.chaseHaste) { mods.chaseHaste = e.chaseHaste; mods.chaseHasteTime = e.chaseHasteTime || 3; mods.chaseCooldown = e.chaseCooldown || 40; }
    if (e.endgameHaste) { mods.endgameHaste = e.endgameHaste; mods.endgameHasteTime = e.endgameHasteTime || 5; }
    mods.outsideTerrorSpeed *= e.outsideTerrorSpeed ?? 1;
    mods.endgameRunSpeed *= e.endgameRunSpeed ?? 1;
    mods.extraHit = mods.extraHit || !!e.extraHit;
    mods.crawlSpeed *= e.crawlSpeed ?? 1;
    mods.bleedoutDurationMult *= e.bleedoutDurationMult ?? 1;
    mods.unbreakable = mods.unbreakable || !!e.unbreakable;
    mods.selfUnhookGuaranteed = mods.selfUnhookGuaranteed || !!e.selfUnhookGuaranteed;
    mods.resilience = mods.resilience || !!e.resilience;
    mods.wellMakeIt = mods.wellMakeIt || !!e.wellMakeIt;
    if (e.rescueHaste) {
      mods.rescueHaste = Math.max(mods.rescueHaste, e.rescueHaste);
      mods.rescueHasteTime = Math.max(mods.rescueHasteTime, e.rescueHasteTime || 0);
    }
    mods.allActionSpeed *= e.allActionSpeed ?? 1;
    mods.gateSpeed *= e.gateSpeed ?? 1;
    mods.unhookProtectionTime += e.unhookProtectionTime ?? 0;
    mods.unhookEnduranceTime = Math.max(mods.unhookEnduranceTime, e.unhookEnduranceTime ?? 0);
    if (e.unhookHaste) {
      mods.unhookHaste = Math.max(mods.unhookHaste, e.unhookHaste);
      mods.unhookHasteTime = Math.max(mods.unhookHasteTime, e.unhookHasteTime ?? 0);
    }
    mods.carrySpeedMult *= e.carrySpeedMult ?? 1;
    mods.endgameSpeed *= e.endgameSpeed ?? 1;
    mods.endgameExposed = mods.endgameExposed || !!e.endgameExposed;
    mods.speedPerGen += e.speedPerGen ?? 0;
    mods.speedPerHook += e.speedPerHook ?? 0;
    mods.endgameAuraRange = Math.max(mods.endgameAuraRange, e.endgameAuraRange ?? 0);
    mods.resetGenOnHit = mods.resetGenOnHit || !!e.resetGenOnHit;
    mods.genHitPenalty += e.genHitPenalty ?? 0;
    mods.oneHitDown = mods.oneHitDown || !!e.oneHitDown;
    mods.gateSlow *= e.gateSlow ?? 1;
    mods.corruptBlock = mods.corruptBlock || !!e.corruptBlock;
    mods.deadlockDuration = Math.max(mods.deadlockDuration, e.deadlockDuration ?? 0);
    mods.trackHealing = mods.trackHealing || !!e.trackHealing;
    mods.skillFailSpeedBoost *= e.skillFailSpeedBoost ?? 1;
    mods.postVaultCooldown = Math.max(mods.postVaultCooldown, e.postVaultCooldown ?? 0);
  }

  // Add-ons with direct equivalents in this game's current modifier system.
  const addonEffects = {
    scraps_wire: { bonusSkillZone: 1.5 },
    clean_cloth: { selfHealSpeed: 1.15 },
    rusted_key: { firstGenBonus: 25 },
    map_fragment: { showPalletAuras: true, showHookAuras: true, nearestGeneratorAura: true },
    styptic: { avoidHitChance: 0.15 },
    syringe: { selfHealSpeed: 1.5 },
    firecracker: { palletStunBonus: 2 },
    broken_compass: { survivorAuraRange: 400 },
    stress_pill: { selfRecoverSpeed: 1.15 },
    field_dressing: { selfHealSpeed: 1.15, repairSpeed: 0.96 },
    signal_thread: { survivorAuraRange: 280 },
    pocket_compass: { showPalletAuras: true, nearestGeneratorAura: true },
    tuned_coil: { skillZone: 1.18, skillSweepSpeed: 1.08 },
    reinforced_boots: { runSpeed: 1.03, vaultSpeed: 0.95 },
    quick_patch: { repairSpeed: 1.08, skillFailPenaltyMult: 1.15 },
    medic_wrap: { healSpeed: 1.15, selfHealSpeed: 1.05 },
    spare_cell: { firstGenBonus: 8, skillBonus: 1 },
    chalk_marks: { showPalletAuras: true },
    silent_solder: { silentSkillFail: true, repairSpeed: 0.95 },
    worn_leather: { runSpeed: 1.08 },
    polished_lens: { skillSweepSpeed: 0.85 },
    gauze: { selfHealSpeed: 1.25 },
    cracked_watch: { skillFailPenaltyMult: 0.95 },
    greased_gears: { skillBonus: 2 },
    spring_insert: { chaseCooldown: -3 },
    lucky_coin: { avoidHitChance: 0.2 },
  };
  for (const addon of ADDON_CATALOGUE) {
    addon.implemented = !!addonEffects[addon.id];
    if (!addon.implemented) addon.description = "Cosmetic only — no gameplay effect.";
  }
  for (const id of addonIds || []) {
    const e = addonEffects[id];
    if (!e) continue;
    mods.skillZone *= e.skillZone ?? 1;
    mods.bonusSkillZone *= e.bonusSkillZone ?? 1;
    mods.runSpeed *= e.runSpeed ?? 1;
    mods.selfHealSpeed *= e.selfHealSpeed ?? 1;
    mods.selfRecoverSpeed *= e.selfRecoverSpeed ?? 1;
    mods.palletStunBonus += e.palletStunBonus ?? 0;
    mods.firstGenBonus += e.firstGenBonus ?? 0;
    mods.unhookProtectionTime = Math.max(mods.unhookProtectionTime, e.unhookProtectionTime ?? 0);
    mods.skillFailPenaltyMult *= e.skillFailPenaltyMult ?? 1;
    mods.skillBonus += e.skillBonus ?? 0;
    mods.skillSweepSpeed *= e.skillSweepSpeed ?? 1;
    mods.silentSkillFail = mods.silentSkillFail || !!e.silentSkillFail;
    mods.repairSpeed *= e.repairSpeed ?? 1;
    mods.healSpeed *= e.healSpeed ?? 1;
    mods.vaultSpeed *= e.vaultSpeed ?? 1;
    if (e.chaseCooldown) mods.chaseCooldown = Math.max(5, (mods.chaseCooldown || 40) + e.chaseCooldown);
    mods.avoidHitChance = Math.min(0.3, (mods.avoidHitChance || 0) + (e.avoidHitChance || 0));
    mods.quietFootsteps = mods.quietFootsteps || !!e.quietFootsteps;
    mods.survivorAuraRange = Math.max(mods.survivorAuraRange, e.survivorAuraRange ?? 0);
    mods.showPalletAuras = mods.showPalletAuras || !!e.showPalletAuras;
    mods.showWindowAuras = mods.showWindowAuras || !!e.showWindowAuras;
    mods.showGateAuras = mods.showGateAuras || !!e.showGateAuras;
    mods.showHookAuras = mods.showHookAuras || !!e.showHookAuras;
    mods.palletAuraRange = Math.max(mods.palletAuraRange, e.palletAuraRange ?? 0);
    mods.windowAuraRange = Math.max(mods.windowAuraRange, e.windowAuraRange ?? 0);
    mods.injuredSurvivorAuraRange = Math.max(mods.injuredSurvivorAuraRange, e.injuredSurvivorAuraRange ?? 0);
    mods.healingAuraRange = Math.max(mods.healingAuraRange, e.healingAuraRange ?? 0);
    mods.kindred = mods.kindred || !!e.kindred;
    mods.wakeUp = mods.wakeUp || !!e.wakeUp;
    mods.windowVaultCooldown = Math.max(mods.windowVaultCooldown, e.windowVaultCooldown ?? 0);
    mods.showStartedGenerators = mods.showStartedGenerators || !!e.showStartedGenerators;
    mods.nearestGeneratorAura = mods.nearestGeneratorAura || !!e.nearestGeneratorAura;
    mods.visionRangeMult *= e.visionRangeMult ?? 1;
    mods.injuredVisionMult *= e.injuredVisionMult ?? 1;
    mods.clueRange *= e.clueRangeMult ?? 1;
  }
  for (const id of addonIds || []) {
    const addon = KILLER_ADDONS.find((a) => a.id === id);
    if (!addon) continue;
    const e = addon.effects || {};
    for (const key of ["abilityRangeMult", "abilityCooldownMult", "abilityDurationMult", "abilitySpeedMult", "attackCooldown", "attackWindupMult", "moveSpeedMult", "chaseSpeed", "carrySpeedMult", "palletBreakSpeed", "clueRangeMult", "auraRangeMult", "trapArmSpeed", "trapRadiusMult", "trapPlaceTimeMult", "implantTimerMult", "implantMoveMult", "implantActionMult", "implantRemovalTimeMult", "implantDrainMult", "sporeInfectionMult", "sporeDecayMult", "sporeDecayDelayMult", "sporeProjectileSpeedMult", "sporeProjectileLifeMult", "sporeRangeMult", "sporeWidthMult", "sporeChargeDrainMult", "sporeRechargeMult", "sporeCorruptDurationMult"]) mods[key] = (mods[key] ?? 1) * (e[key] ?? 1);
    mods.trapPinBonus += e.trapPinBonus ?? 0;
    mods.auraRangeBonus += e.auraRangeBonus ?? 0;
    mods.implantAuraRangeBonus += e.implantAuraRangeBonus ?? 0;
  }
  return mods;
}

export function getPerksForRole(role) {
  return role === "killer" ? KILLER_PERKS : SURVIVOR_PERKS;
}