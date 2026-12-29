// Original Nightfall icon illustrations. Each perk has a bespoke two-motif
// composition; the same artwork is reused at every display size.
// All paths use a 32 x 32 coordinate system and are independent of fonts.
const motifs = {
  gear: '<circle cx="16" cy="16" r="9"/><circle cx="16" cy="16" r="3"/><path d="M16 3v4m0 18v4M3 16h4m18 0h4M7 7l3 3m12 12 3 3M7 25l3-3M22 10l3-3"/>',
  wrench: '<path d="M23 4a8 8 0 0 0-9 10L4 24l4 4 10-10A8 8 0 0 0 28 9l-6 5-4-4z"/>',
  heart: '<path d="M16 27S3 19 3 11c0-7 9-9 13-2 4-7 13-5 13 2 0 8-13 16-13 16Z"/><path d="M5 16h7l3-5 3 9 3-4h6"/>',
  wind: '<path d="M3 10h18c7 0 7-8 2-8M2 16h25c5 0 5 8 0 8M6 22h12c5 0 5 7 0 7"/>',
  shield: '<path d="M16 3 28 8v9c0 6-6 10-12 13C10 27 4 23 4 17V8Z"/><path d="m10 16 4 4 8-9"/>',
  bolt: '<path d="m18 2-14 17h11l-1 11 14-18H17z" fill="currentColor" fill-opacity=".55"/>',
  eye: '<path d="M2 16Q16-1 30 16 16 33 2 16Z"/><circle cx="16" cy="16" r="5"/><path d="M16 13v6"/>',
  clock: '<circle cx="16" cy="17" r="12"/><path d="M16 8v10l6 3M11 2h10"/>',
  boot: '<path d="M7 5h12v11l8 4 2 7H4v-6l3-6Z"/><path d="M8 10h8m-8 5h8M5 23h22"/>',
  ghost: '<path d="M6 29V13a10 10 0 0 1 20 0v16l-5-5-5 5-5-5Z"/><circle cx="12" cy="13" r="1.5" fill="currentColor"/><circle cx="20" cy="13" r="1.5" fill="currentColor"/>',
  moon: '<path d="M24 3A13 13 0 1 0 29 24 12 12 0 0 1 24 3Z" fill="currentColor" fill-opacity=".35"/><path d="m10 4 2 4-4 2-2-4Z"/>',
  building: '<path d="M3 29V10h12v19M15 29V3h14v26M7 15h4m-4 5h4m8-11h5m-5 5h5m-5 5h5M1 29h30"/>',
  runner: '<circle cx="22" cy="6" r="3"/><path d="m10 13 7-5 7 8 6-2M17 10l-5 11 8 1 3 7M12 21l-7 7M2 9h8M1 16h6"/>',
  window: '<rect x="4" y="3" width="24" height="26" rx="2"/><path d="M16 4v24M5 15h22m-19-5 4-4m8 17 4-4"/>',
  hand: '<path d="M9 26 4 17l3-2 5 5V6q0-4 4-2v10-10q3-4 6 0v10-7q4-3 5 1v10l-5 11H12Z"/>',
  target: '<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="6"/><circle cx="16" cy="16" r="1" fill="currentColor"/><path d="M16 1v5m0 20v5M1 16h5m20 0h5"/>',
  circuit: '<path d="M4 4h13v9h11v15H15v-9H4Z"/><circle cx="4" cy="4" r="2"/><circle cx="28" cy="28" r="2"/><path d="m19 3-4 6 6 2-4 6"/>',
  scales: '<path d="M16 3v25M5 28h22M4 8h24M7 8l-5 12h10Zm18 0-5 12h10Z"/>',
  spark: '<path d="m16 2 3 10 11 4-11 4-3 10-4-10-10-4 10-4Z"/><path d="m5 4 3 3m16 17 3 3m0-23-3 3M5 27l3-3"/>',
  armor: '<path d="m5 5 7-3 4 5 4-5 7 3 2 9-6 3v12H9V17l-6-3Z"/><path d="M16 8v20m-7-10 14 0"/>',
  peak: '<path d="M2 28 12 9l5 9 5-14 8 24Z"/><path d="m8 17 4 3 4-3m3-6 3 3 2-2"/>',
  cross: '<path d="M11 3h10v8h8v10h-8v8H11v-8H3V11h8Z" fill="currentColor" fill-opacity=".3"/>',
  bag: '<rect x="3" y="10" width="26" height="19" rx="4"/><path d="M11 10V4h10v6m-5 4v11m-5-5h10"/>',
  sunrise: '<path d="M2 23h28M7 23a9 9 0 0 1 18 0M16 3v5M3 10l4 4m22-4-4 4M4 28h24"/>',
  beacon: '<path d="M10 29h12l-2-13h-8ZM8 16h16V9H8Zm5-7V5h6v4M1 10l4 2m22 0 4-2M3 3l4 4m18 0 4-4"/>',
  link: '<path d="M12 6 7 3 2 8l1 7 6 6 6-1 4-5m1-9 5-3 5 5-1 7-6 6-6-1-4-5M10 12l12 8"/>',
  radio: '<path d="M5 11h22v17H5Zm4 0L25 3M9 15h14m-14 4h8m-8 4h8"/><circle cx="23" cy="22" r="2"/>',
  crystal: '<path d="m16 2 12 8-5 17-7 3-7-3-5-17Z"/><path d="m4 10 12 6 12-6M16 16V30M9 27l7-25 7 25"/>',
  droplet: '<path d="M16 2C13 9 5 17 5 22a11 8 0 0 0 22 0C27 17 19 9 16 2Z"/><path d="M10 21q0 5 5 5"/>',
  people: '<circle cx="10" cy="8" r="4"/><circle cx="23" cy="10" r="3"/><path d="M2 29V17q8-7 16 0v12Zm18 0V19q6-5 10 0v10Z"/>',
  hourglass: '<path d="M6 3h20M6 29h20M9 3v5q0 5 7 8-7 4-7 9v4M23 3v5q0 5-7 8 7 4 7 9v4M12 26l4-5 4 5Z"/>',
  gate: '<path d="M3 29V4h26v25M7 29V8h18v21M16 8v21m-7-14 5 5-5 5m14-10-5 5 5 5"/>',
  feather: '<path d="M4 29 26 5M7 24C1 7 13 2 29 3c0 15-7 26-22 21Z"/><path d="m13 19-1-8m6 4 8-1"/>',
  leaf: '<path d="M4 28C2 7 15 3 29 3c0 15-7 25-25 25ZM4 28 24 8m-11 11v-8m5 3h8"/>',
  net: '<path d="M2 3 30 29M12 3l18 17M22 3l8 7M2 13l18 16M2 23l7 6M30 3 2 29M20 3 2 20M10 3 2 10M30 13 12 29M30 23l-7 6"/>',
  anchor: '<circle cx="16" cy="6" r="4"/><path d="M16 10v19M9 15h14M3 20v4q13 12 26 0v-4M3 20l5 2m21-2-5 2"/>',
  arrow: '<path d="M3 21 20 4l8 8-17 17-8-1ZM17 7l8 8M4 24l5 5"/>',
  flame: '<path d="M15 2c5 9 0 10 8 13l2-6c7 15 1 21-9 21S1 21 6 10l3 7Z"/><path d="M16 19q-8 8 0 11 8-3 0-11Z"/>',
  thorn: '<path d="M3 29 29 3M9 23l-5-10 12 3-3-11 11 3M17 15l10 2-3 9"/>',
  fist: '<path d="M3 15V8h6v6-9h6v9-11h6v11-8h6v11l3 5-9 8H10l-7-9Z"/><path d="M3 15h14v6h-7"/>',
  lock: '<rect x="5" y="13" width="22" height="16" rx="2"/><path d="M10 13V8a6 6 0 0 1 12 0v5"/><circle cx="16" cy="20" r="2"/><path d="M16 22v3"/>',
  hammer: '<path d="m5 5 9-3 15 12-7 8-7-6L4 29l-3-4L13 12Z"/>',
  ear: '<path d="M8 13a10 10 0 1 1 18 6c-3 4-8 4-8 8q-5 6-9 0l1-6M13 12q5-8 10-1 2 5-5 8l-3 5"/>',
  skull: '<path d="M6 20Q0 3 16 3t10 17l-4 2v7H10v-7Z"/><circle cx="11" cy="13" r="3"/><circle cx="21" cy="13" r="3"/><path d="m16 17-2 4h4Zm-3 8v4m6-4v4"/>',
  gauge: '<path d="M3 26v-5a13 13 0 0 1 26 0v5ZM7 16l3 2m6-9v4m10 3-3 2M16 22l8-10"/><circle cx="16" cy="22" r="2"/>',
  wave: '<path d="M2 16h5l3-11 5 23 5-21 4 9h6M3 29h26"/>',
  mask: '<path d="M3 5q13 6 26 0v12q-2 8-13 13Q5 25 3 17Z"/><path d="m6 12 8 4-7 2m19-6-8 4 7 2M13 25h6"/>',
  storm: '<path d="M4 17a7 7 0 0 1 4-13 10 10 0 0 1 16 2q8 0 5 11ZM15 18l-6 8h7l-2 5 10-11h-7"/>',
  chain: '<rect x="3" y="3" width="11" height="19" rx="5" transform="rotate(-38 8 12)"/><rect x="18" y="10" width="11" height="19" rx="5" transform="rotate(-38 23 20)"/><path d="m11 10 10 12"/>',
  barricade: '<path d="M4 5h24v8H4Zm0 14h24v8H4ZM8 13v6m16-6v6M11 5l-7 8m19-8-7 8m-5 6-7 8m19-8-7 8"/>',
  crack: '<path d="M3 3h26v26H3Zm15 0-5 10 9 5-9 11M13 13l-10 5m19 0 7-8"/>',
  power: '<path d="M16 2v14M9 6A12 12 0 1 0 23 6"/><path d="M4 29h24"/>',
  switch: '<rect x="4" y="9" width="24" height="14" rx="7"/><circle cx="21" cy="16" r="5"/><path d="M7 3h18M7 29h18"/>',
  coin: '<circle cx="16" cy="16" r="13"/><path d="M16 6v20m5-17h-8q-6 5 3 7 9 2 3 7h-8"/>',
  scroll: '<path d="M6 4h20v23H7q-6 0-4-6l3-1ZM6 20h17q5 0 3 7M11 9h10m-10 5h10"/>',
  magnet: '<path d="M4 5h8v12a4 4 0 0 0 8 0V5h8v13c0 16-24 16-24 0ZM4 11h8m8 0h8"/>',
  timer: '<circle cx="16" cy="17" r="12"/><path d="M16 5V1m-5 0h10m4 6 3-3M16 10v7l-6 5"/>',
  track: '<path d="M3 4h10L3 28h10L25 4h4L19 28h10M9 9h14M6 17h14m-17 7h14"/>',
  bandage: '<rect x="3" y="10" width="26" height="12" rx="6" transform="rotate(-38 16 16)"/><rect x="11" y="11" width="10" height="10" rx="1" transform="rotate(-38 16 16)"/><path d="M15 14h2m-2 4h2"/>',
  compass: '<circle cx="16" cy="16" r="13"/><path d="m22 5-4 13-9 9 4-13Z" fill="currentColor" fill-opacity=".45"/><path d="M16 2v3m0 22v3M2 16h3m22 0h3"/>',
  bell: '<path d="M5 23h22l-4-5V11a7 7 0 0 0-14 0v7ZM13 26q3 5 6 0M16 2v2"/>',
  bars: '<path d="M3 29V22h5v7Zm10 0V14h5v15Zm10 0V5h6v24Z"/><path d="m3 13 10-7 7 2 9-6"/>',
  spiral: '<path d="M16 16c-4 0-4-6 1-6 8 0 8 13-2 13-16 0-16-21 3-21 20 0 15 28-5 28"/>',
  piston: '<path d="M5 4h22v8H5Zm4 8h14v6H9Zm4 6h6v10h-6ZM3 28h26"/>',
  crown: '<path d="m3 7 7 7 6-12 6 12 7-7-4 19H7ZM8 21h16"/>',
  whistle: '<path d="M3 11h18a9 9 0 1 1-9 12l-9-4Z"/><circle cx="21" cy="20" r="4"/><path d="M4 6h8m3-3h7"/>',
};

// Primary and secondary subjects are individually selected to represent the
// perk's theme/effect, rather than randomly assigning symbols to IDs.
const survivor = {
  field_mechanic:"wrench gear", combat_medic:"heart cross", lightfoot:"feather wind",
  second_wind_legacy:"wind heart", safe_hands:"hand shield", quick_thinker:"bolt target",
  ghost_walker:"ghost boot", shadow_meld:"moon ghost", urban_evader:"building feather",
  adrenaline_rush:"heart bolt", marathoner:"runner clock", sprint_burst:"runner bolt",
  lithe:"window runner", steady_hands:"hand target", perfect_focus:"target spark",
  technician:"circuit wrench", all_or_nothing:"scales spark", hyperfocus:"eye target",
  iron_skin:"armor shield", last_stand:"peak heart", dead_hard:"shield runner",
  self_medicate:"bag heart", field_medic:"cross bag", second_wind:"heart sunrise",
  sixth_sense:"eye moon", windows_opp:"window compass", empathy:"people heart",
  spine_chill:"eye wave", shadowborn:"moon eye", saboteur:"wrench crack",
  wiretap:"radio eye", glass_cannon:"crystal bolt", blood_pact:"droplet link",
  kindred:"people link", borrowed_time:"hourglass shield", wells_make_it:"cross people",
  hope:"sunrise spark", wake_up:"sunrise gate", quiet_step:"boot moon",
  low_profile:"ghost feather", overcome:"peak runner", fixated:"target boot",
  nimble_fingers:"hand clock", streetwise:"building gear", unbreakable:"shield crack",
  resilience:"heart armor", deliverance:"gate hand", botany_knowledge:"leaf cross",
  clairvoyance:"crystal eye", hyperaware:"eye spark", built_different:"armor window",
  made_for_this:"gear heart", no_mither:"boot droplet", high_stakes:"coin target",
  buckle_up:"link armor", safety_net:"net shield", fast_track:"track gate",
  safe_harbor:"anchor shield", last_breath:"wind hourglass", rally_cry:"whistle people",
  circuit_medic:"circuit cross", quick_repair:"gear bolt", last_resort:"shield sunrise",
};
const killer = {
  predator_instinct:"eye compass", savage_pursuit:"runner thorn", hex_overgrowth:"thorn circuit",
  heavy_hand:"fist hammer", closing_distance:"arrow runner", hex_last_light:"flame eye",
  deadlock:"lock gear", brutal_strength:"hammer fist", enduring:"armor peak",
  whispers:"ear moon", ruin:"crack gear", relentless:"wave arrow", keen_senses:"ear target",
  hex_ruin:"crack flame", hex_noed:"skull gate", overwhelming:"mask wave",
  unnerving:"gauge eye", thanatophobia:"skull hourglass", nurses_calling:"cross beacon",
  play_food:"runner mask", fire_up:"flame bars", hex_devour:"flame crown",
  corrupt:"thorn lock", save_best:"crown target", merciless_storm:"storm gauge",
  rancor:"eye flame", gearhead:"gear mask", lockdown:"lock circuit", iron_grip:"fist chain",
  chain_hunt:"chain eye", no_way_out:"gate lock", scorched_circuit:"circuit flame",
  pressure_valve:"piston gauge", clinical_instinct:"eye cross", cruel_calibration:"target gauge",
  rattled_nerves:"wave timer", splintered_maul:"hammer crack", demolition_order:"scroll barricade",
  aftershock:"wave gear", gatekeeper_protocol:"gate scroll", blackout_clause:"power scroll",
  rust_and_ruin:"gear crack", last_barrier:"barricade lock", false_start:"timer lock",
  surgical_pressure:"cross gauge", fracture_point:"crack target", generator_tax:"coin gear",
  locked_out:"lock gate", pressure_spike:"gauge bolt", iron_rebuke:"fist gear",
  wrecking_crew:"hammer gear", hex_static:"bolt circuit", closed_circuit:"circuit lock",
  triage_hunter:"cross compass", pressure_bomb:"gauge storm", hex_dread:"mask flame",
  hard_reset:"power gear", breach_protocol:"gate crack",
};

const art = {};
function illustrate(pair, isKiller) {
  const [primary, secondary] = pair.split(" ");
  if (!motifs[primary] || !motifs[secondary]) throw new Error("Unmapped perk illustration: " + pair);
  const light = isKiller ? "#fee5d5" : "#e4fff1";
  const accent = isKiller ? "#f5a66e" : "#99d8c7";
  const dark = isKiller ? "#442319" : "#163d37";
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">' +
    '<defs><radialGradient id="glow"><stop stop-color="' + dark + '"/><stop offset="1" stop-color="#071018"/></radialGradient></defs>' +
    '<path d="M32 1 63 32 32 63 1 32Z" fill="url(#glow)" stroke="' + accent + '" stroke-opacity=".55"/>' +
    '<path d="M11 32 32 11 53 32 32 53Z" stroke="' + accent + '" stroke-opacity=".18"/>' +
    '<g transform="translate(10 8) scale(1.23)" color="' + light + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + motifs[primary] + '</g>' +
    '<circle cx="45" cy="45" r="14" fill="#071018" stroke="' + accent + '" stroke-width="1.5"/>' +
    '<g transform="translate(35 35) scale(.625)" color="' + accent + '" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + motifs[secondary] + '</g></svg>';
}
for (const [id, pair] of Object.entries(survivor)) art[id] = illustrate(pair, false);
for (const [id, pair] of Object.entries(killer)) art[id] = illustrate(pair, true);
export const PERK_ART = Object.freeze(art);
const urls = Object.freeze(Object.fromEntries(Object.entries(art).map(([id, svg]) => [id, "data:image/svg+xml," + encodeURIComponent(svg)])));
export function getPerkArt(id) { return Object.hasOwn(urls, id) ? urls[id] : undefined; }
