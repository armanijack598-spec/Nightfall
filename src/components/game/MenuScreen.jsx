import React, { useRef, useState } from "react";
import {
  Skull,
  User,
  HeartPulse,
  Wrench,
  Wind,
  Activity,
  Hammer,
  Shield,
  Ear,
  Play,
  BookOpen,
  Settings,
  Crosshair,
  Zap,
  Eye,
  Clock,
  Download,
} from "lucide-react";
import { KILLERS } from "@/game/config";
import { downloadGameFiles } from "@/game/downloadSource";
import { SURVIVOR_PERKS, KILLER_PERKS, ADDON_CATALOGUE, KILLER_ADDONS } from "@/game/perks";

const PERK_ICONS = { Wrench, HeartPulse, Wind, Activity, Hammer, Shield, Ear, Skull, Zap, Eye };

const KILLER_STATS = {
  stalker: { speed: 5, attack: 4, ability: 5 },
  trapper: { speed: 3, attack: 4, ability: 4 },
  infector: { speed: 4, attack: 4, ability: 5 },
};

function StatBar({ label, value }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-[9px] uppercase tracking-wider text-slate-400">{label}</span>
      <div className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className={`h-1.5 w-4 rounded-sm ${i <= value ? "bg-amber-400" : "bg-slate-700"}`}
          />
        ))}
      </div>
    </div>
  );
}

function effectTone(line, role = "survivor") {
  const text = String(line || "").toLowerCase();
  const isKiller = role === "killer";

  // First identify who the effect acts on. Explicit references take priority;
  // otherwise infer the affected side from the mechanic being described.
  let affectedSide = null;
  if (/\b(survivors?|generators?|healing|self[- ]healing|repair speed|skill checks?|vault(?:ing)?|pallets?|bleed[- ]?out|unhook(?:ing)?|escape gates?)\b/.test(text)) {
    affectedSide = "survivor";
  }
  if (/\b(killer|killers|killer power|lunge|terror radius|trap(?:s|ping)?|spore|purge|attack recovery|basic attack|hook(?:ing)?)\b/.test(text)) {
    // "Killer aura revealed to Survivors" is still a Survivor-facing effect.
    if (!/\bkiller(?:'s)? aura\b.*\b(revealed|shown)\b/.test(text)) affectedSide = "killer";
  }
  if (/\b(survivors?|their)\b/.test(text) && /\b(aura|revealed|shown|tracked|detected)\b/.test(text)) affectedSide = "survivor";
  if (!affectedSide && /\byou\b|\byour\b/.test(text)) affectedSide = role;
  if (!affectedSide) affectedSide = role;

  const change = text.match(/\b(increased?|raises?|raised|boosted|boosts?|gains?|gained|reduced?|decreased?|lowers?|lowered|shortened?|shortens?|lengthened?|lengthens?|faster|slower|greater|higher|lower|longer|shorter|wider|narrower)\b/);
  const signedChange = text.match(/(?:^|\s)([+-])\s*\d/);
  let direction = null;
  if (change) {
    const word = change[0];
    direction = /reduc|decreas|lower|shorten|slower|shorter|narrower/.test(word) ? "down" : "up";
  } else if (signedChange) {
    direction = signedChange[1] === "-" ? "down" : "up";
  }

  if (!direction) {
    if (/\b(no longer|does not|cannot|can't|prevents?|suppresses?)\b/.test(text)) return affectedSide === role ? "bad" : "good";
    return "neutral";
  }

  // Increasing a penalty/impairment is harmful to the affected side.
  const harmfulMetric = /\b(penalt(?:y|ies)|regression|impairment|drain rate|bleed[- ]?out rate|noise notification|detection by the killer)\b/.test(text);
  // Cooldowns and durations are better when they take less time.
  const timeMetric = /\b(cooldown|recharge time|recovery time|wind[- ]?up|placement time|removal time|search time|duration|timer|takes? longer|time to)\b/.test(text);
  // Performance metrics are better when they increase.
  const performanceMetric = /\b(speed|movement|repair|healing|vault|range|reach|radius|distance|width|size|progress|infection|stun duration|crawl)\b/.test(text);

  let helpsAffectedSide = null;
  if (harmfulMetric) helpsAffectedSide = direction === "down";
  else if (timeMetric) helpsAffectedSide = direction === "down";
  else if (performanceMetric) helpsAffectedSide = direction === "up";

  // Specific mechanic overrides prevent generic words from misclassifying
  // Skill Check penalties, aura information, and stun duration.
  if (/\bskill check\b/.test(text) && /\bpenalt/.test(text)) helpsAffectedSide = direction === "down";
  if (/\b(aura|revealed|shown|tracked|detected)\b/.test(text)) {
    if (/\b(survivors?|survivor aura)\b/.test(text)) { affectedSide = "killer"; helpsAffectedSide = true; }
    if (/\bkiller(?:'s)? aura\b/.test(text)) helpsAffectedSide = !isKiller;
  }
  if (/\bstun\b/.test(text)) helpsAffectedSide = /longer|increased|extended|greater/.test(change?.[0] || "") ? !isKiller : isKiller;

  if (helpsAffectedSide === null) {
    if (/\bbonus|additional|extra|grants?|gain\b/.test(text)) helpsAffectedSide = true;
    else if (/\blose|loses|penalty|penalties|takes? longer|slower\b/.test(text)) helpsAffectedSide = false;
    else return "neutral";
  }

  const helpsRole = affectedSide === role ? helpsAffectedSide : !helpsAffectedSide;
  return helpsRole ? "good" : "bad";
}

function EffectLines({ description, role = "survivor" }) {
  // Split every independently stated effect before classifying it.
  const lines = String(description || "No description is available for this entry.")
    .split(/\\r?\\n|;\\s*|\\s*,?\\s+\\bbut\\b\\s+/i)
    .flatMap((part) => part.split(/\\s+\\band\\b\\s+(?=(?:your|the|a|an|survivors?|killer|generator|skill check|movement|repair|healing|vault|range|duration|cooldown|tank|stream|spray|implant|aura|removal|infection|action|movement|implant|spore)\\b)/i))
    .map((line) => line.replace(/^\\s*[•·-]\\s*/, "").trim().replace(/[;,]\\s*$/, "").replace(/[.]$/, "").trim())
    .filter(Boolean)
    .map((line, index) => ({ id: index, line, tone: effectTone(line, role) }));

  const positives = lines.filter((effect) => effect.tone === "good");
  const negatives = lines.filter((effect) => effect.tone === "bad");
  const other = lines.filter((effect) => effect.tone === "neutral");

  const renderGroup = (effects, title, color) => effects.length > 0 && (
    <section className="space-y-2">
      <h3 className={"text-[10px] font-black uppercase tracking-[0.18em] " + color}>
        • {title}{effects.length > 1 ? "s" : ""}
      </h3>
      {effects.map((effect) => (
        <div key={effect.id} className="rounded-lg bg-slate-800/50 px-3 py-2">
          <p className={"text-sm leading-relaxed " + color}>{effect.line}</p>
        </div>
      ))}
    </section>
  );

  return (
    <div className="space-y-3">
      {renderGroup(positives, "Positive Effect", "text-emerald-300")}
      {renderGroup(negatives, "Negative Effect", "text-red-400")}
      {renderGroup(other, "Other Effect", "text-slate-300")}
    </div>
  );
}
export default function MenuScreen({ config, setConfig, onStart, onTutorial, onSettings }) {
  const isSurvivor = config.mode === "survivor";
  const perks = isSurvivor ? SURVIVOR_PERKS : KILLER_PERKS;
  const selectedKiller = KILLERS[config.killerType];
  const [perkPage, setPerkPage] = useState(0);
  const [addonPage, setAddonPage] = useState(0);
  const [detail, setDetail] = useState(null);
  const longPressTimer = useRef(null);
  const longPressTriggered = useRef(false);
  const perkPages = Math.max(1, Math.ceil(perks.length / 12));
  const visiblePerks = perks.slice(perkPage * 12, perkPage * 12 + 12);
  const beginLongPress = (item, kind) => {
    longPressTriggered.current = false;
    clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      longPressTriggered.current = true;
      setDetail({ ...item, kind, role: kind === "perk" ? (item.role || config.mode) : (item.killer ? "killer" : "survivor") });
    }, 500);
  };
  const endLongPress = () => {
    clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  };
  const handleItemClick = (callback) => {
    if (longPressTriggered.current) {
      longPressTriggered.current = false;
      return;
    }
    callback();
  };

  const setMode = (mode) => {
    setPerkPage(0);
    setAddonPage(0);
    setConfig({ ...config, mode, perks: [], addons: mode === "survivor" ? (config.addons || []) : [] });
  };
  const togglePerk = (id) => {
    const active = config.perks.includes(id);
    if (active) setConfig({ ...config, perks: config.perks.filter((p) => p !== id) });
    else if (config.perks.length < 4) setConfig({ ...config, perks: [...config.perks, id] });
  };
  const selectedAddons = isSurvivor ? (config.addons || []) : (config.killerAddons || []);
  const availableAddons = isSurvivor ? ADDON_CATALOGUE : KILLER_ADDONS.filter((addon) => addon.killer === config.killerType);
  const addonPages = Math.max(1, Math.ceil(availableAddons.length / 12));
  const visibleAddons = availableAddons.slice(addonPage * 12, addonPage * 12 + 12);
  const toggleAddon = (id) => {
    const active = selectedAddons.includes(id);
    if (active) setConfig(isSurvivor ? { ...config, addons: selectedAddons.filter((a) => a !== id) } : { ...config, killerAddons: selectedAddons.filter((a) => a !== id) });
    else if (selectedAddons.length < 2) setConfig(isSurvivor ? { ...config, addons: [...selectedAddons, id] } : { ...config, killerAddons: [...selectedAddons, id] });
  };

  return (
    <div className="relative h-full w-full overflow-y-auto bg-slate-950 text-slate-100">
      {/* backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(185,28,28,0.22),transparent_55%),radial-gradient(ellipse_at_85%_100%,rgba(245,158,11,0.12),transparent_50%)]" />
        <div
          className="absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.16) 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "radial-gradient(ellipse at center, black 30%, transparent 80%)",
            WebkitMaskImage: "radial-gradient(ellipse at center, black 30%, transparent 80%)",
          }}
        />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-red-500/60 to-transparent" />
      </div>

      <div className="relative mx-auto flex min-h-full max-w-6xl flex-col px-4 py-4 sm:px-6 sm:py-5">
        {/* header */}
        <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.35em] text-red-400/90">
              <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
              Asymmetrical Horror Survival
            </div>
            <h1 className="mt-1 font-heading text-4xl font-black leading-none tracking-[0.12em] text-slate-50 sm:text-5xl">
              NIGHT<span className="text-red-500">FALL</span>
            </h1>
            <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.42em] text-amber-300/90">
              The Last Circuit
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onTutorial}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-amber-400/60 hover:text-amber-200"
            >
              <BookOpen className="h-4 w-4" /> Tutorial
            </button>
            <button
              onClick={onSettings}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-amber-400/60 hover:text-amber-200"
            >
              <Settings className="h-4 w-4" /> Settings
            </button>
            <button
              onClick={downloadGameFiles}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-amber-400/60 hover:text-amber-200"
            >
              <Download className="h-4 w-4" /> Files
            </button>
          </div>
        </header>

        {/* main config grid */}
        <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-3">
          {/* Mode */}
          <section className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70 p-3 backdrop-blur-sm">
            <h2 className="mb-2 text-[10px] font-bold uppercase tracking-[0.25em] text-slate-400">
              1 · Choose Your Side
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setMode("survivor")}
                className={`group rounded-lg border p-2.5 text-left transition ${
                  isSurvivor
                    ? "border-amber-400/70 bg-amber-400/10 shadow-[0_0_20px_rgba(245,158,11,0.12)]"
                    : "border-slate-700/80 bg-slate-950/50 hover:border-slate-500"
                }`}
              >
                <div className="flex items-center gap-2">
                  <User className={`h-4 w-4 ${isSurvivor ? "text-amber-300" : "text-slate-400"}`} />
                  <span className="text-sm font-bold">Survivor</span>
                </div>
                <p className="mt-1 text-[10px] leading-snug text-slate-400">
                  You + 3 AI survivors vs an AI killer. Repair 5 generators and escape.
                </p>
              </button>
              <button
                onClick={() => setMode("killer")}
                className={`group rounded-lg border p-2.5 text-left transition ${
                  !isSurvivor
                    ? "border-red-500/70 bg-red-500/10 shadow-[0_0_20px_rgba(239,68,68,0.12)]"
                    : "border-slate-700/80 bg-slate-950/50 hover:border-slate-500"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Skull className={`h-4 w-4 ${!isSurvivor ? "text-red-400" : "text-slate-400"}`} />
                  <span className="text-sm font-bold">Killer</span>
                </div>
                <p className="mt-1 text-[10px] leading-snug text-slate-400">
                  Hunt 4 AI survivors with distinct personalities. Sacrifice at least 3.
                </p>
              </button>
            </div>

            <div className="mt-3 space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5 text-[10px] leading-relaxed text-slate-400">
              <p className="flex items-center gap-1.5 text-slate-300">
                <Clock className="h-3.5 w-3.5 text-amber-400" />
                {isSurvivor
                  ? "Repair, rescue, heal, drop pallets, vault windows and hide in lockers. All 5 generators power the exit gates."
                  : "Patrol generators, chase with prediction, break pallets, carry survivors to hooks and defend the gates."}
              </p>
            </div>
          </section>

          {/* Killer selection */}
          <section className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70 p-3 backdrop-blur-sm">
            <h2 className="mb-2 text-[10px] font-bold uppercase tracking-[0.25em] text-slate-400">
              2 · {isSurvivor ? "The Killer Hunting You" : "Choose Your Killer"}
            </h2>
            <div className="flex flex-1 flex-col gap-2">
              {Object.values(KILLERS).map((k) => {
                const active = config.killerType === k.id;
                const stats = KILLER_STATS[k.id];
                return (
                  <button
                    key={k.id}
                    onClick={() => setConfig({ ...config, killerType: k.id, killerAddons: (config.killerAddons || []).filter((id) => KILLER_ADDONS.some((a) => a.id === id && a.killer === k.id)) })}
                    className={`flex-1 rounded-lg border p-2.5 text-left transition ${
                      active
                        ? "border-red-500/70 bg-red-500/10"
                        : "border-slate-700/80 bg-slate-950/50 hover:border-slate-500"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-3 w-3 rounded-full border border-white/20"
                          style={{ backgroundColor: k.color }}
                        />
                        <span className="text-sm font-bold">{k.name}</span>
                      </div>
                      <span className="text-[9px] uppercase tracking-wider text-slate-400">{k.title}</span>
                    </div>
                    <p className="mt-1 text-[10px] leading-snug text-slate-400">{k.description}</p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                      <StatBar label="Speed" value={stats.speed} />
                      <StatBar label="Strike" value={stats.attack} />
                      <StatBar label="Power" value={stats.ability} />
                    </div>
                    <div className="mt-2 flex items-center gap-1.5 text-[10px] text-amber-300/90">
                      <Zap className="h-3 w-3" /> {k.ability.name}
                      <span className="text-slate-500">—</span>
                      <span className="text-slate-400">{k.ability.description}</span>
                    </div>
                  </button>
                );
              })}
              <div className="rounded-lg border border-dashed border-violet-500/40 bg-violet-950/20 p-2.5 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-violet-200">The Hollow</span>
                  <span className="rounded border border-violet-400/30 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-violet-300">Coming Soon</span>
                </div>
                <p className="mt-1 text-[10px] leading-snug text-slate-500">A new presence is stirring beyond the circuit. Its identity and power remain unknown.</p>
              </div>
            </div>
          </section>

          {/* Loadout */}
          <section className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70 p-3 backdrop-blur-sm">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[10px] font-bold uppercase tracking-[0.25em] text-slate-400">
                3 · {isSurvivor ? "Survivor Loadout" : "Killer Loadout"}
              </h2>
              <span className="text-[10px] text-slate-500">{config.perks.length}/4 selected · {perks.length} perks</span>
            </div>
            <div className="mb-2 flex items-center justify-between rounded-md bg-slate-950/60 px-2 py-1.5"><button onClick={() => setPerkPage((p) => Math.max(0, p - 1))} disabled={perkPage === 0} className="rounded px-2 py-1 text-xs font-bold text-amber-300 disabled:opacity-30">‹ PREV</button><span className="text-[10px] font-semibold text-slate-400">PAGE {perkPage + 1} / {perkPages} · 12 PER PAGE</span><button onClick={() => setPerkPage((p) => Math.min(perkPages - 1, p + 1))} disabled={perkPage >= perkPages - 1} className="rounded px-2 py-1 text-xs font-bold text-amber-300 disabled:opacity-30">NEXT ›</button></div>
            <div className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-4">
              {visiblePerks.map((perk) => {
                const active = config.perks.includes(perk.id);
                const Icon = PERK_ICONS[perk.icon];
                return (
                  <button
                    key={perk.id}
                    onClick={() => handleItemClick(() => togglePerk(perk.id))}
                    onContextMenu={(e) => { e.preventDefault(); clearTimeout(longPressTimer.current); setDetail({ ...perk, kind: "perk", role: perk.role || config.mode }); }}
                    onPointerDown={(e) => { if (e.button === 0) beginLongPress(perk, "perk"); }}
                    onPointerUp={endLongPress}
                    onPointerCancel={endLongPress}
                    onPointerLeave={endLongPress}
                    aria-pressed={active}
                    title={`${perk.name}: ${perk.description}`}
                    className={`group flex min-w-0 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-center transition ${active ? "bg-slate-800/80" : "hover:bg-slate-800/50"}`}
                  >
                    <span className={`flex h-12 w-12 rotate-45 items-center justify-center border-2 shadow-lg transition sm:h-14 sm:w-14 ${active ? (isSurvivor ? "border-amber-300 bg-amber-500/25 shadow-amber-500/20" : "border-red-400 bg-red-500/25 shadow-red-500/20") : "border-slate-600 bg-slate-900 group-hover:border-slate-400"} ${perk.implemented === false ? "opacity-50" : ""}`}>
                      <span className="-rotate-45">{Icon ? <Icon className={`h-5 w-5 ${active ? "text-amber-200" : "text-slate-300"}`} /> : <span className={`text-2xl leading-none ${active ? "text-amber-200" : "text-slate-300"}`}>{perk.icon}</span>}</span>
                    </span>
                    <span className={`max-w-full text-[9px] font-bold leading-tight ${active ? "text-slate-100" : "text-slate-400"}`}>{perk.name}</span>
                    {perk.implemented === false && <span className="text-[7px] uppercase tracking-wide text-amber-400/80">Catalogue</span>}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[9px] leading-snug text-slate-500">
              Select up to four perks. Tap an icon to equip it; long-press (or right-click) to read its full effect.
            </p>
            {<div className="mt-3 border-t border-slate-800 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">{isSurvivor ? "Survivor Add-ons" : `${selectedKiller.name} Ability Add-ons`}</h3>
                <span className="text-[10px] text-slate-500">{selectedAddons.length}/2 selected · {availableAddons.length} available</span>
              </div>
              <div className="mb-2 flex items-center justify-between rounded-md bg-slate-950/60 px-2 py-1.5"><button onClick={() => setAddonPage((p) => Math.max(0, p - 1))} disabled={addonPage === 0} className="rounded px-2 py-1 text-xs font-bold text-cyan-300 disabled:opacity-30">‹ PREV</button><span className="text-[10px] font-semibold text-slate-400">PAGE {addonPage + 1} / {addonPages}</span><button onClick={() => setAddonPage((p) => Math.min(addonPages - 1, p + 1))} disabled={addonPage >= addonPages - 1} className="rounded px-2 py-1 text-xs font-bold text-cyan-300 disabled:opacity-30">NEXT ›</button></div>
              <div className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-5">
                {visibleAddons.map((addon) => {
                  const active = selectedAddons.includes(addon.id);
                  const rarityColor = addon.rarity === "IRIDESCENT" ? "text-fuchsia-300" : addon.rarity === "ASHEN" ? "text-slate-400" : addon.rarity === "VERY RARE" ? "text-purple-300" : addon.rarity === "RARE" ? "text-blue-300" : addon.rarity === "UNCOMMON" ? "text-emerald-300" : "text-slate-400";
                  const supported = addon.implemented;
                  return <button key={addon.id} onClick={() => handleItemClick(() => toggleAddon(addon.id))} onContextMenu={(e) => { e.preventDefault(); clearTimeout(longPressTimer.current); setDetail({ ...addon, kind: "add-on", role: addon.killer ? "killer" : "survivor" }); }} onPointerDown={(e) => { if (e.button === 0) beginLongPress(addon, "add-on"); }} onPointerUp={endLongPress} onPointerCancel={endLongPress} onPointerLeave={endLongPress} aria-pressed={active} title={`${addon.name} (${addon.rarity}): ${addon.description}`} className={`group flex min-w-0 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-center transition ${active ? "bg-slate-800/80" : "hover:bg-slate-800/50"}`}>
                    <span className={`flex h-10 w-10 rotate-45 items-center justify-center border-2 shadow-md transition sm:h-12 sm:w-12 ${active ? "border-cyan-300 bg-cyan-500/25 shadow-cyan-500/20" : "border-slate-600 bg-slate-900 group-hover:border-slate-400"} ${!supported ? "opacity-50" : ""}`}><span className="-rotate-45 text-lg text-cyan-200">◇</span></span>
                    <span className={`max-w-full text-[8px] font-bold leading-tight ${active ? "text-slate-100" : "text-slate-400"}`}>{addon.name}</span>
                    {active && <span className="text-[7px] font-black uppercase tracking-wide text-cyan-300">Equipped</span>}
                    <span className={`text-[7px] font-bold uppercase ${rarityColor}`}>{addon.rarity}</span>
                  </button>;
                })}
              </div>
            </div>}
          </section>
        </div>


        {detail && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4" onClick={() => setDetail(null)}>
            <section role="dialog" aria-modal="true" aria-labelledby="loadout-detail-title" className="max-h-[82vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-600 bg-slate-950 p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="mb-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-400">{detail.kind === "perk" ? "Perk Details" : `Add-on · ${detail.rarity || ""}`}</p>
                  <h2 id="loadout-detail-title" className="mt-1 text-xl font-black text-slate-50">{detail.name}</h2>
                </div>
                <button type="button" onClick={() => setDetail(null)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800">CLOSE</button>
              </div>
              {detail.implemented === false && <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300">Not active in gameplay · Catalogue entry only</p>}
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Effect</p>
                <EffectLines description={detail.description} role={detail.role || config.mode} />
              </div>
              {detail.rarity && <p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">Rarity: {detail.rarity}</p>}
            </section>
          </div>
        )}

        {/* footer */}
        <footer className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="hidden max-w-md text-[10px] leading-relaxed text-slate-500 sm:block">
            <span className="font-semibold text-slate-400">Desktop:</span> WASD/Arrows move · Shift run · Space primary ·
            E interact · Q ability. <span className="font-semibold text-slate-400">Touch:</span> joystick + tap Run to toggle sprint; action buttons appear when available.
          </div>
          <button
            onClick={() => onStart({ ...config })}
            className="group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-red-600 to-amber-500 px-6 py-3 text-sm font-black uppercase tracking-[0.2em] text-slate-950 shadow-[0_0_30px_rgba(239,68,68,0.35)] transition hover:brightness-110 active:scale-[0.99] sm:w-auto sm:min-w-[240px]"
          >
            <Play className="h-4 w-4" />
            Enter the Night
            <Crosshair className="h-4 w-4 opacity-70" />
          </button>
        </footer>
      </div>
    </div>
  );
}