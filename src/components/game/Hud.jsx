import React from "react";
import PerkIcon from "@/components/game/PerkIcon";
import { Pause, Bug, Zap, Timer, Crosshair, BookOpen } from "lucide-react";

const STATUS_LABEL = {
  healthy: "Healthy",
  injured: "Injured",
  downed: "Downed",
  carried: "Carried",
  hooked: "Hooked",
  sacrificed: "Sacrificed",
  escaped: "Escaped",
  implanted: "Implanted",
};

const STATUS_CLASS = {
  healthy: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  injured: "bg-red-500/15 text-red-300 border-red-500/30",
  downed: "bg-red-600/25 text-red-200 border-red-500/40",
  carried: "bg-orange-500/20 text-orange-200 border-orange-500/40",
  hooked: "bg-red-700/30 text-red-200 border-red-500/50",
  sacrificed: "bg-slate-700/40 text-slate-400 border-slate-600/40",
  escaped: "bg-emerald-600/25 text-emerald-200 border-emerald-500/40",
  implanted: "bg-lime-500/20 text-lime-200 border-lime-400/50",
};

function fmtTime(t) {
  const s = Math.max(0, Math.floor(t));
  const m = Math.floor(s / 60);
  const ss = s % 60;
  return `${m}:${ss < 10 ? "0" : ""}${ss}`;
}

function MiniBar({ value, className }) {
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
      <div className={`h-full ${className}`} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export default function Hud({ snapshot, settings, onPause, onLoadout, onToggleDebug, onCheats }) {
  if (!snapshot) return null;
  const isSurvivor = snapshot.mode === "survivor";
  const player = snapshot.player;
  const alive = snapshot.survivors.filter((s) => s.status !== "escaped" && s.status !== "sacrificed");

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none font-body text-slate-100">
      {/* Top-left: objective + survivors */}
      <div className="hud-left absolute left-2 top-2 flex w-[188px] flex-col gap-1.5 sm:left-3 sm:top-3 sm:w-[210px]">
        <div className="rounded-lg border border-slate-700/70 bg-slate-950/75 px-2.5 py-1.5 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-slate-400">Objective</span>
            {snapshot.powerOn && (
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-emerald-300">
                Gates Powered
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold leading-tight text-amber-200">{snapshot.objective}</div>
          {snapshot.collapseRemaining != null && <div className="mt-1 text-[9px] font-black uppercase tracking-wider text-red-300">Endgame Collapse · {Math.floor(snapshot.collapseRemaining / 60)}:{String(Math.floor(snapshot.collapseRemaining % 60)).padStart(2, "0")}</div>}
          <div className="mt-1.5 flex items-center gap-1">
            {Array.from({ length: snapshot.gensNeeded }).map((_, i) => (
              <span
                key={i}
                className={`h-1.5 flex-1 rounded-full ${
                  i < snapshot.gensDone ? "bg-emerald-400" : "bg-slate-700"
                }`}
              />
            ))}
            <span className="ml-1 font-mono text-[10px] text-slate-300">
              {snapshot.gensDone}/{snapshot.gensNeeded}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          {snapshot.survivors.map((s) => {
            const isHooked = s.status === "hooked";
            const label =
              s.status === "hooked"
                ? s.hookStage >= 2
                  ? "Struggle II"
                  : "Hooked I"
                : STATUS_LABEL[s.status] || s.status;
            return (
              <div
                key={s.id}
                className={`rounded-md border bg-slate-950/70 px-2 py-1 backdrop-blur-sm ${
                  s.isPlayer && isSurvivor ? "border-amber-400/50" : "border-slate-800/80"
                } ${s.status === "sacrificed" || s.status === "escaped" ? "opacity-60" : ""}`}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="relative inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-full"
                    style={{ background: s.infection > 0 ? `conic-gradient(#a3e635 ${s.infection}%, #334155 0)` : s.color, boxShadow: s.infection > 0 ? "0 0 7px rgba(163,230,53,.45)" : "none" }}
                    title={s.infection > 0 ? `Infection ${Math.round(s.infection)}%` : s.color}
                  ><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: s.color }} /></span>
                  <span className="truncate text-[10px] font-bold">{s.name}</span>
                  <span
                    className={`ml-auto shrink-0 rounded border px-1 py-px text-[8px] font-semibold uppercase tracking-wide ${
                      STATUS_CLASS[s.status] || ""
                    }`}
                  >
                    {label}
                  </span>
                </div>
                {isHooked && s.hookTimer > 0 && (
                  <div className="mt-1">
                    <MiniBar
                      value={Math.min(1, s.hookTimer / (s.hookStage >= 2 ? 22 : 38))}
                      className={s.hookStage >= 2 ? "bg-orange-400" : "bg-amber-400"}
                    />
                  </div>
                )}
                {s.selfUnhookAnimation > 0 && <div className="mt-1 animate-pulse text-[8px] font-black uppercase tracking-wider text-amber-300">Attempting self-unhook…</div>}
                {!s.hasImplant && s.infection > 0 && <div className="mt-0.5 text-[8px] font-bold text-lime-300">Spore infection · {Math.round(s.infection)}%</div>}
                {s.hasImplant && s.implantMax > 0 && (
                  <div className="mt-1">
                    <MiniBar value={s.implantTimer / s.implantMax} className="bg-lime-400" />
                    <div className="mt-0.5 text-[8px] text-lime-200">{isHooked ? "Implant paused while hooked" : `Search stations ${s.implantSearched || 0}/${s.implantStations || 4} · ${Math.ceil(s.implantTimer)}s`}</div>
                    {s.removeProgress > 0 && <MiniBar value={s.removeProgress} className="bg-cyan-300" />}
                  </div>
                )}
                {!!s.statusEffects?.length && <div className="mt-1 flex flex-wrap gap-1.5">{s.statusEffects.map((effect) => <span key={effect.name} title={`${effect.name} · ${Math.ceil(effect.time)}s`} className="rounded border border-slate-600/70 bg-slate-800/80 px-1 py-px text-[7px] font-bold uppercase tracking-wide text-slate-300">{effect.name}</span>)}</div>}
                {s.status === "downed" && (
                  <div className="mt-1">
                    <MiniBar value={(s.bleedout || 0) / 90} className="bg-red-400" />
                    <div className="mt-0.5 text-[8px] text-red-300">Bleeding out · {Math.ceil(s.bleedout || 0)}s</div>
                    {(s.revive > 0 || s.recover > 0) && <MiniBar value={Math.max(s.revive, s.recover)} className="bg-emerald-400" />}
                  </div>
                )}
                {s.status === "carried" && s.wiggle > 0 && (
                  <div className="mt-1">
                    <MiniBar value={s.wiggle} className="bg-amber-400" />
                  </div>
                )}
                {s.status === "injured" && s.heal > 0 && (
                  <div className="mt-1">
                    <MiniBar value={s.heal} className="bg-emerald-400" />
                  </div>
                )}
                {s.inLocker && (
                  <div className="mt-0.5 text-[8px] uppercase tracking-wider text-blue-300">Hidden in locker</div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {isSurvivor && snapshot.playerItem && <div className="absolute bottom-[78px] left-1/2 -translate-x-1/2 rounded-lg border border-cyan-400/40 bg-slate-950/85 px-2 py-1 text-[9px] font-bold text-cyan-200 sm:bottom-[88px]">{snapshot.playerItem.name} · {Math.ceil(snapshot.playerItem.charges)}/{snapshot.playerItem.maxCharges}</div>}
      {/* Equipped loadout: illustrated perk tiles */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 sm:bottom-4">
        <div className="flex items-center gap-1">
          {(snapshot.loadout?.perks || []).slice(0, 4).map((perk) => {
            return <div key={perk.id} title={`${perk.name}${perk.disabled ? " · DISABLED" : perk.active ? " · ACTIVE" : perk.spent ? " · USED" : perk.cooldownTotal > 0 ? ` · ${perk.cooldownRemaining > 0 ? `${Math.ceil(perk.cooldownRemaining)}s` : "READY"}` : ""}`} className={`relative flex h-9 w-9 items-center justify-center rounded-md border bg-slate-950/95 shadow-lg sm:h-11 sm:w-11 ${perk.disabled || (!perk.active && perk.spent) || !perk.implemented ? "border-slate-600/60 opacity-60" : perk.active ? "border-emerald-300 ring-1 ring-emerald-400/70" : "border-amber-400/80"}`}>
              <PerkIcon id={perk.id} name={perk.name} className="h-full w-full" />
              {!perk.disabled && !perk.spent && perk.cooldownTotal > 0 && perk.cooldownRemaining > 0 && <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-md" style={{ background: `conic-gradient(rgba(2,6,23,.88) 0deg ${Math.min(360, Math.max(0, perk.cooldownRemaining / perk.cooldownTotal * 360))}deg, transparent ${Math.min(360, Math.max(0, perk.cooldownRemaining / perk.cooldownTotal * 360))}deg 360deg)` }} />}
              {(perk.cooldownTotal > 0 || perk.active || perk.spent || perk.disabled) && <span className="absolute -bottom-1 -right-1 rounded bg-slate-950 px-0.5 text-[7px] font-bold text-amber-300">{perk.disabled ? "OFF" : perk.active ? "ON" : perk.spent ? "USED" : perk.cooldownRemaining > 0 ? `${Math.ceil(perk.cooldownRemaining)}s` : "RDY"}</span>}
              {perk.stacks > 0 && <span className="absolute -right-1 -top-1 rounded-full border border-amber-300/60 bg-amber-500 px-1 text-[7px] font-black leading-3 text-slate-950">{perk.stacks}</span>}
            </div>;
          })}
        </div>
        {(snapshot.loadout?.addons || []).length > 0 && <div className="flex flex-col gap-2">
          {(snapshot.loadout?.addons || []).map((addon) => <div key={addon.id} title={addon.name} className={`flex h-5 w-5 rotate-45 items-center justify-center border-2 bg-slate-950/90 ${addon.implemented ? "border-cyan-400/70" : "border-slate-600/60 opacity-60"}`}><span className="-rotate-45 text-[8px] text-cyan-200">◇</span></div>)}
        </div>}
      </div>

      {/* Top-center: timer, prompt, messages */}
      <div className="absolute left-1/2 top-2 flex -translate-x-1/2 flex-col items-center gap-1 sm:top-3">
        <div className="flex items-center gap-2 rounded-full border border-slate-700/70 bg-slate-950/80 px-3 py-1 backdrop-blur-sm">
          <Timer className="h-3.5 w-3.5 text-amber-400" />
          <span className="font-mono text-base font-bold leading-none tabular-nums tracking-wider">
            {fmtTime(snapshot.time)}
          </span>
          <span className="hidden text-[9px] uppercase tracking-wider text-slate-400 sm:inline">
            {isSurvivor ? snapshot.killerName : `${alive.length} left`}
          </span>
        </div>
        {snapshot.feedback && <div role="status" className={`max-w-[190px] rounded-lg border bg-slate-950/95 px-2.5 py-1.5 text-center text-[10px] font-bold shadow-lg ${snapshot.feedback.tone === "success" ? "border-emerald-500/60 text-emerald-200" : "border-amber-500/60 text-amber-200"}`}>{snapshot.feedback.text}</div>}
        {isSurvivor && (snapshot.loadout?.perks || []).filter(p=>p.activeAbility).length > 0 && <div className="hidden max-w-[220px] flex-wrap justify-center gap-1 sm:flex">{snapshot.loadout.perks.filter(p=>p.activeAbility).map(p=><span key={p.id} title={p.abilityReason} className={`rounded border bg-slate-950/85 px-1.5 py-1 text-[9px] ${p.abilityReady ? "border-emerald-500/50 text-emerald-200" : "border-slate-700 text-slate-400"}`}>{({"dead_hard":1,"clairvoyance":2,"wiretap":3})[p.id]} · {p.name}</span>)}</div>}
      </div>

      {/* Top-right: buttons + ability + debug */}
      <div className="hud-right absolute right-2 top-2 flex flex-col items-end gap-1.5 sm:right-3 sm:top-3">
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button onClick={onLoadout} aria-label="View perk and add-on effects" className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-950/75 text-amber-300 backdrop-blur-sm"><BookOpen className="h-4 w-4" /></button>
          <button onClick={onCheats} aria-label="Open cheat menu" className="flex h-8 w-8 items-center justify-center rounded-lg border border-fuchsia-500/50 bg-slate-950/75 text-fuchsia-300 backdrop-blur-sm"><Crosshair className="h-4 w-4" /></button>
          <button
            onClick={onToggleDebug}
            aria-label="Toggle performance overlay"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border backdrop-blur-sm transition ${
              settings.debug
                ? "border-amber-400/70 bg-amber-400/15 text-amber-300"
                : "border-slate-700/70 bg-slate-950/75 text-slate-300 hover:text-amber-200"
            }`}
          >
            <Bug className="h-4 w-4" />
          </button>
          <button
            onClick={onPause}
            aria-label="Pause"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-950/75 text-slate-300 backdrop-blur-sm transition hover:text-amber-200"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>

        {!isSurvivor && player && (
          <div className="w-[176px] rounded-lg border border-slate-700/70 bg-slate-950/75 px-2.5 py-1.5 backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-red-300">
                <Zap className="h-3 w-3" /> {player.killerType === "infector" ? "Spore Stream" : player.abilityName}
              </span>
              <span className="font-mono text-[10px] text-slate-300">
                {player.killerType === "stalker" ? `${player.rushCharges}/${player.rushMaxCharges}` : player.killerType === "infector" ? (player.sporeRecharging ? `${player.abilityCooldown.toFixed(1)}s` : `${Math.ceil(player.sporeCharge)}%`) : (player.abilityCooldown > 0 ? `${player.abilityCooldown.toFixed(1)}s` : "READY")}
              </span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-red-500 to-amber-400"
                style={{
                  width: `${player.killerType === "stalker" ? (player.rushRecharge > 0 ? Math.max(0, Math.min(1, 1 - player.rushRecharge / (player.abilityMax || 1))) * 100 : 100) : player.killerType === "infector" ? Math.max(0, Math.min(100, player.sporeCharge || 0)) : Math.max(0, Math.min(1, 1 - player.abilityCooldown / (player.abilityMax || 1))) * 100}%`,
                }}
              />
            </div>
            {player.killerType === "stalker" && <div className="mt-1 text-[9px] text-slate-400">{player.rushRecharge > 0 ? `Next charge: ${player.rushRecharge.toFixed(1)}s` : "Both charges ready"} · Q Rush / C Dash</div>}
            {player.maxTraps > 0 && (
              <div className="mt-1 flex items-center justify-between text-[9px] text-slate-400">
                <span>Traps ready</span>
                <span className="font-mono text-amber-300">
                  {player.trapsLeft}/{player.maxTraps}
                </span>
              </div>
            )}
            {player.carrying && (
              <div className="mt-1 text-[9px] font-semibold text-orange-300">
                Carrying {player.carryingName} — find a hook
              </div>
            )}
            {player.killerType === "infector" && <div className="mt-1 text-[9px] font-semibold text-lime-300">{player.sporeRecharging ? "Spore tank recharging." : "Hold Spore and drag to aim. Hooks are separate."}</div>}
            {player.killerType === "infector" && player.corruptPurgeRemaining > 0 && <div className="mt-1 rounded border border-rose-400/40 bg-rose-950/50 px-1.5 py-1 text-[9px] font-black uppercase tracking-wider text-rose-200">Corrupt Purge · {Math.ceil(player.corruptPurgeRemaining)}s · hits injure / down</div>}
            {player.dormantTimer > 0 && <div className="mt-1 text-[9px] font-semibold text-lime-200">Dormant {player.dormantTimer.toFixed(0)}s</div>}
            {player.stunTimer > 0 && (
              <div className="mt-1 text-[9px] font-semibold text-amber-300">
                Stunned {player.stunTimer.toFixed(1)}s
              </div>
            )}
            {!!player.statusEffects?.length && <div className="mt-1 flex flex-wrap gap-1">{player.statusEffects.map((effect) => <span key={effect.name} className="rounded border border-amber-400/30 bg-amber-500/10 px-1 py-px text-[8px] font-bold uppercase text-amber-200">{effect.name.replaceAll("_", " ")} · {Math.ceil(effect.time)}s</span>)}</div>}
          </div>
        )}

        {settings.debug && (
          <div className="w-[176px] rounded-lg border border-amber-400/30 bg-slate-950/85 px-2.5 py-1.5 font-mono text-[9px] leading-relaxed text-amber-100/90 backdrop-blur-sm">
            <div className="mb-0.5 flex items-center gap-1 text-[8px] font-bold uppercase tracking-widest text-amber-400">
              <Crosshair className="h-3 w-3" /> Debug / Perf
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">FPS</span>
              <span>{snapshot.debug.fps.toFixed(0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Frame</span>
              <span>{snapshot.debug.frameMs.toFixed(1)} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Update</span>
              <span>{snapshot.debug.updateMs.toFixed(2)} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Render</span>
              <span>{snapshot.debug.renderMs.toFixed(2)} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Snapshot</span>
              <span>{snapshot.debug.snapshotMs.toFixed(2)} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Callback</span>
              <span>{snapshot.debug.callbackMs.toFixed(2)} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Long task max</span>
              <span>{snapshot.debug.longTaskMs > 0 ? `${snapshot.debug.longTaskMs.toFixed(1)} ms` : "None"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Long tasks (30s)</span>
              <span>{snapshot.debug.longTaskRecentCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Recent max</span>
              <span>{snapshot.debug.longTaskRecentMax > 0 ? `${snapshot.debug.longTaskRecentMax.toFixed(1)} ms` : "None"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">AI cost</span>
              <span>{snapshot.debug.aiMs.toFixed(2)} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">AI peak</span>
              <span>{snapshot.debug.aiMax.toFixed(2)} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Entities</span>
              <span>{snapshot.debug.entities}</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom-center desktop hint */}
      <div className="absolute bottom-1.5 left-1/2 hidden -translate-x-1/2 rounded-full bg-slate-950/60 px-3 py-0.5 text-[9px] text-slate-400 backdrop-blur-sm sm:block">
        {isSurvivor
          ? "WASD move · Shift run · Space/E interact"
          : "WASD move · Space strike · E interact · Q ability"}
      </div>
    </div>
  );
}