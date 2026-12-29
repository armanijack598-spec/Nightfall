import React from "react";
import PerkIcon from "@/components/game/PerkIcon";
import { RotateCcw, Home, Skull, Trophy, Clock, Wrench, HeartPulse, Shield, Zap } from "lucide-react";

const STATUS_LABEL = {
  healthy: "Healthy",
  injured: "Injured",
  downed: "Downed",
  carried: "Carried",
  hooked: "Hooked",
  sacrificed: "Sacrificed",
  escaped: "Escaped",
};

const STATUS_COLOR = {
  escaped: "text-emerald-300",
  sacrificed: "text-red-400",
  hooked: "text-red-300",
  injured: "text-amber-300",
  downed: "text-orange-300",
  carried: "text-orange-300",
  healthy: "text-emerald-300",
};

function fmtTime(t) {
  const s = Math.floor(t || 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Stat({ label, value, icon: Icon }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
      <Icon className="h-4 w-4 shrink-0 text-amber-400" />
      <div className="min-w-0">
        <div className="text-[9px] uppercase tracking-wider text-slate-500">{label}</div>
        <div className="truncate font-mono text-sm font-bold text-slate-100">{value}</div>
      </div>
    </div>
  );
}

export default function EndScreen({ result, onPlayAgain, onNewArena, onMenu }) {
  if (!result) return null;
  const isSurvivor = result.mode === "survivor";
  const won = isSurvivor ? result.playerOutcome === "escaped" : result.winner === "killer";
  const title = isSurvivor
    ? result.playerOutcome === "escaped"
      ? "You Escaped"
      : "You Were Sacrificed"
    : won
      ? "The Night Is Yours"
      : "The Survivors Escaped";
  const subtitle = isSurvivor
    ? won
      ? "The gates close behind you. Dawn is close."
      : "The circuit claims another. Try again."
    : won
      ? `${result.kills} of 4 survivors sacrificed to ${result.killerName}.`
      : `Only ${result.kills} of 4 survivors were sacrificed.`;

  const ps = result.playerStats || {};

  return (
    <div className="relative flex h-full w-full items-start justify-center overflow-y-auto [&>*]:my-auto bg-slate-950 p-4 text-slate-100">
      <div className="pointer-events-none absolute inset-0">
        <div
          className={`absolute inset-0 ${
            won
              ? "bg-[radial-gradient(ellipse_at_center,rgba(245,158,11,0.18),transparent_60%)]"
              : "bg-[radial-gradient(ellipse_at_center,rgba(185,28,28,0.22),transparent_60%)]"
          }`}
        />
      </div>

      <div className="relative w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-2xl backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${
              won ? "border-amber-400/60 bg-amber-400/15 text-amber-300" : "border-red-500/50 bg-red-500/15 text-red-400"
            }`}
          >
            {won ? <Trophy className="h-6 w-6" /> : <Skull className="h-6 w-6" />}
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-slate-500">
              {isSurvivor ? "Survivor" : `Killer · ${result.killerName}`}
            </div>
            <h1
              className={`font-heading text-3xl font-black leading-tight tracking-wide sm:text-4xl ${
                won ? "text-amber-200" : "text-red-300"
              }`}
            >
              {title}
            </h1>
            <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Stat label="Match Time" value={fmtTime(result.time)} icon={Clock} />
          <Stat label="Map" value={result.mapName || "Unknown"} icon={Wrench} />
          <Stat label="Generators" value={`${result.gensDone}/5`} icon={Wrench} />
          <Stat label="Sacrificed" value={`${result.kills}/4`} icon={Skull} />
          <Stat label="Escaped" value={`${result.escapes}/4`} icon={Trophy} />
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Survivors</div>
            <div className="space-y-1.5">
              {result.survivors.map((s, i) => (
                <div key={i} className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                    <span className="w-14 truncate font-semibold">{s.name}</span>
                    <span className="w-24 truncate text-[10px] text-slate-500">{s.label}</span>
                    <span className={`ml-auto text-[11px] font-semibold ${STATUS_COLOR[s.status] || "text-slate-300"}`}>
                      {STATUS_LABEL[s.status] || s.status}
                    </span>
                  </div>
                  <div className="pl-5 text-[9px] text-slate-500">
                    Repairs {s.stats?.repaired || 0} · Rescues {s.stats?.rescued || 0} · Heals {s.stats?.healed || 0} · Vaults {s.stats?.vaults || 0} · Stuns {s.stats?.stuns || 0} · Ability uses {s.stats?.abilityUses || 0}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
              {isSurvivor ? "Your Match" : "Killer Stats"}
            </div>
            {isSurvivor ? (
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300">
                <span className="flex items-center gap-1 text-slate-400">
                  <Wrench className="h-3 w-3" /> Repairs
                </span>
                <span className="font-mono">{ps.repaired || 0}</span>
                <span className="flex items-center gap-1 text-slate-400">
                  <HeartPulse className="h-3 w-3" /> Rescues
                </span>
                <span className="font-mono">{ps.rescued || 0}</span>
                <span className="flex items-center gap-1 text-slate-400">
                  <HeartPulse className="h-3 w-3" /> Heals
                </span>
                <span className="font-mono">{ps.healed || 0}</span>
                <span className="flex items-center gap-1 text-slate-400">
                  <Shield className="h-3 w-3" /> Pallet stuns
                </span>
                <span className="font-mono">{ps.stuns || 0}</span>
                <span className="flex items-center gap-1 text-slate-400">
                  <Zap className="h-3 w-3" /> Vaults
                </span>
                <span className="font-mono">{ps.vaults || 0}</span>
                <span className="flex items-center gap-1 text-slate-400"><Zap className="h-3 w-3" /> {isSurvivor ? "Perk uses" : "Power uses"}</span>
                <span className="font-mono">{isSurvivor ? (ps.abilityUses || 0) : (ps.powerUses || 0)}</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300">
                <span className="flex items-center gap-1 text-slate-400">
                  <Zap className="h-3 w-3" /> Hits
                </span>
                <span className="font-mono">{ps.hits || 0}</span>
                <span className="flex items-center gap-1 text-slate-400">
                  <Skull className="h-3 w-3" /> Hooks
                </span>
                <span className="font-mono">{ps.hooks || 0}</span>
                <span className="flex items-center gap-1 text-slate-400">
                  <Wrench className="h-3 w-3" /> Pallets broken
                </span>
                <span className="font-mono">{ps.palletsBroken || 0}</span>
                <span className="flex items-center gap-1 text-slate-400">
                  <Shield className="h-3 w-3" /> Gens damaged
                </span>
                <span className="font-mono">{ps.kicks || 0}</span>
                <span className="flex items-center gap-1 text-slate-400">
                  <Zap className="h-3 w-3" /> Traps placed
                </span>
                <span className="font-mono">{ps.trapsPlaced || 0}</span>
                <span className="flex items-center gap-1 text-slate-400"><Skull className="h-3 w-3" /> Downs</span>
                <span className="font-mono">{ps.downs || 0}</span>
                <span className="flex items-center gap-1 text-slate-400"><Zap className="h-3 w-3" /> Traps triggered</span>
                <span className="font-mono">{ps.trapsTriggered || 0}</span>
              </div>
            )}
          </div>
        </div>

        {isSurvivor && <section className="mt-4 rounded-xl border border-cyan-900/50 bg-slate-950/60 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">Your Equipped Survivor Add-ons</div>
            <span className="text-[9px] font-bold text-slate-500">{(result.playerAddons || []).length}/2</span>
          </div>
          {(result.playerAddons || []).length ? <div className="grid gap-2 sm:grid-cols-2">
            {result.playerAddons.map((addon) => <div key={addon.id} className="rounded-lg border border-cyan-900/40 bg-cyan-950/20 p-2">
              <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-cyan-100">{addon.name}</span><span className="text-[8px] font-black uppercase text-cyan-400">{addon.rarity}</span></div>
              <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{addon.description}</p>
            </div>)}
          </div> : <p className="text-[10px] text-slate-500">No Survivor add-ons were equipped this match.</p>}
        </section>}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-red-900/50 bg-slate-950/60 p-3">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-red-300">Killer Perks</div>
            <div className="space-y-2">{(result.killerPerks || []).map((perk) => <div key={perk.id} className="flex gap-2 text-[10px]"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-red-500/40 bg-red-950/50 text-sm"><PerkIcon id={perk.id} className="h-full w-full" /></span><div><div className="font-bold text-slate-100">{perk.name}</div><p className="text-slate-400">{perk.description}</p></div></div>)}</div>
          </div>
          <div className="rounded-xl border border-emerald-900/50 bg-slate-950/60 p-3">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300">Survivor Perks</div>
            <div className="space-y-3">{(result.survivorLoadouts || []).map((loadout) => <div key={loadout.name}><div className="mb-1 flex items-center gap-2 text-[9px] font-bold text-emerald-200"><span>{loadout.name}</span>{loadout.build && <span className="rounded border border-emerald-800/70 px-1 py-px text-[8px] uppercase tracking-wider text-emerald-400">{loadout.build} build</span>}</div><div className="space-y-1">{loadout.perks.map((perk) => <div key={perk.id} className="flex gap-2 text-[10px]"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-emerald-500/30 bg-emerald-950/40"><PerkIcon id={perk.id} className="h-full w-full" /></span><div><div className="font-bold text-slate-100">{perk.name}</div><p className="text-slate-500">{perk.description}</p></div></div>)}</div>{(loadout.addons || []).length > 0 && <div className="mt-2 border-t border-slate-800 pt-2"><div className="mb-1 text-[8px] font-black uppercase tracking-wider text-cyan-300">Add-ons</div>{loadout.addons.map((addon) => <div key={addon.id} className="mb-2 text-[10px]"><div className="flex flex-wrap items-center gap-2"><span className="font-bold text-cyan-100">{addon.name}</span>{addon.rarity && <span className="text-[8px] font-black uppercase tracking-wider text-cyan-400">{addon.rarity}</span>}</div><p className="text-slate-400">{addon.description}</p></div>)}</div>}</div>)}</div>
          </div>
        </div>

        <div className="sticky bottom-0 z-10 mt-4 flex flex-col gap-2 rounded-xl border border-slate-700 bg-slate-900/95 p-2 shadow-2xl backdrop-blur sm:flex-row">
          <button
            onClick={onPlayAgain}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-amber-500 px-4 py-3 text-sm font-black uppercase tracking-[0.15em] text-slate-950 transition hover:brightness-110 active:scale-[0.99]"
          >
            <RotateCcw className="h-4 w-4" /> Rematch
          </button>
          {onNewArena && <button onClick={onNewArena} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-cyan-400/50 bg-cyan-950/50 px-4 py-3 text-sm font-bold text-cyan-100 hover:bg-cyan-900/60">New Arena</button>}
          <button
            onClick={onMenu}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950/60 px-4 py-3 text-sm font-bold uppercase tracking-[0.15em] text-slate-200 transition hover:border-amber-400/60"
          >
            <Home className="h-4 w-4" /> Loadout / Menu
          </button>
        </div>
      </div>
    </div>
  );
}