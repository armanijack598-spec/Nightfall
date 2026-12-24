import React, { useRef, useState } from "react";
import { Hand, Swords, Zap, Footprints, Lock, Crosshair } from "lucide-react";

function ActionButton({ input, action, label, icon: Icon, size = "md", cooldown = 0, disabled = false, accent = "amber", toggle = false, defaultActive = false, aimable = false }) {
  const [active, setActive] = useState(defaultActive);
  const aimOrigin = useRef({ x: 0, y: 0 });
  const handleDown = (e) => {
    e.preventDefault();
    if (disabled) return;
    aimOrigin.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
      // ignore
    }
    if (toggle) {
      setActive(input.toggle(action));
      return;
    }
    setActive(true);
    input.press(action);
  };
  const handleUp = (e) => {
    e.preventDefault();
    if (toggle) return;
    setActive(false);
    input.release(action);
    if (aimable) input.clearAimDirection();
  };
  const dim = size === "lg" ? "h-[76px] w-[76px] sm:h-[88px] sm:w-[88px]" : "h-[58px] w-[58px] sm:h-[64px] sm:w-[64px]";
  const color =
    accent === "red"
      ? "border-red-400/60 bg-red-500/20 text-red-100 active:bg-red-500/40"
      : accent === "blue"
        ? "border-sky-400/60 bg-sky-500/20 text-sky-100 active:bg-sky-500/40"
        : "border-amber-400/60 bg-amber-500/15 text-amber-100 active:bg-amber-500/35";
  return (
    <button
      type="button"
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerMove={(e) => { if (aimable && active) input.setAimDirection(e.clientX - aimOrigin.current.x, e.clientY - aimOrigin.current.y); }}
      onPointerCancel={handleUp}
      onPointerLeave={(e) => {
        if (active && e.buttons === 0) handleUp(e);
      }}
      onContextMenu={(e) => e.preventDefault()}
      disabled={disabled}
      className={`pointer-events-auto relative flex ${dim} touch-none select-none flex-col items-center justify-center gap-0.5 rounded-full border-2 backdrop-blur-sm transition-transform ${color} ${
        active ? "scale-95" : "scale-100"
      } ${disabled ? "opacity-40" : ""}`}
      aria-label={label}
    >
      <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
      <span className="text-[8px] font-bold uppercase tracking-wider sm:text-[9px]">{label}</span>
      {cooldown > 0 && (
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-slate-950/70 font-mono text-xs font-bold text-slate-200">
          {cooldown.toFixed(1)}
        </span>
      )}
    </button>
  );
}

export default function TouchControls({ input, snapshot }) {
  const isSurvivor = snapshot.mode === "survivor";
  const player = snapshot.player || {};
  const playerSurvivor = snapshot.survivors.find((s) => s.isPlayer);
  const playerStatus = isSurvivor ? playerSurvivor?.status : null;
  const locked = isSurvivor && (playerStatus === "hooked" || playerStatus === "carried");
  const activePerks = (snapshot.loadout?.perks || []).filter((perk) => perk.activeAbility && perk.cooldownRemaining <= 0 && perk.implemented);
  const canUsePerks = !locked && playerStatus !== "downed" && playerStatus !== "carried";
  const baseRef = useRef(null);
  const pointerId = useRef(null);
  const origin = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const lookPointer = useRef(null);
  const lookLast = useRef({ x: 0, y: 0 });
  const onLookDown = (e) => {
    e.preventDefault();
    lookPointer.current = e.pointerId;
    lookLast.current = { x: e.clientX, y: e.clientY };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
  };
  const onLookMove = (e) => {
    if (lookPointer.current !== e.pointerId) return;
    e.preventDefault();
    input.lookBy(e.clientX - lookLast.current.x, e.clientY - lookLast.current.y);
    lookLast.current = { x: e.clientX, y: e.clientY };
  };
  const onLookUp = (e) => {
    if (lookPointer.current === e.pointerId) lookPointer.current = null;
  };

  const updateFromEvent = (e) => {
    const base = baseRef.current;
    if (!base) return;
    const { x: cx, y: cy } = origin.current;
    const radius = base.offsetWidth / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    const max = radius * 0.72;
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    setKnob({ x: dx, y: dy });
    const nx = dx / max;
    const ny = dy / max;
    const nlen = Math.hypot(nx, ny);
    if (nlen < 0.16) input.setJoystick(0, 0);
    else input.setJoystick(nx, ny);
  };

  const onDown = (e) => {
    e.preventDefault();
    if (pointerId.current !== null) return;
    pointerId.current = e.pointerId;
    origin.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
      // ignore
    }
    updateFromEvent(e);
  };
  const onMove = (e) => {
    if (pointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateFromEvent(e);
  };
  const onUp = (e) => {
    if (pointerId.current !== e.pointerId) return;
    pointerId.current = null;
    setKnob({ x: 0, y: 0 });
    input.setJoystick(0, 0);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-30">
      {/* Independent right-side look pad. */}
      <div
        onPointerDown={onLookDown}
        onPointerMove={onLookMove}
        onPointerUp={onLookUp}
        onPointerCancel={onLookUp}
        onLostPointerCapture={onLookUp}
        onContextMenu={(e) => e.preventDefault()}
        className="pointer-events-auto absolute right-0 top-0 h-[56%] w-1/2 touch-none select-none"
        style={{ touchAction: "none" }}
      >
        <span className="pointer-events-none absolute right-5 top-1/2 rounded-full border border-white/10 bg-slate-950/15 px-2 py-1 text-[8px] font-bold uppercase tracking-[0.18em] text-white/25">Drag to look</span>
      </div>
      {/* Joystick */}
      <div
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onLostPointerCapture={onUp}
        onContextMenu={(e) => e.preventDefault()}
        className="pointer-events-auto absolute bottom-0 left-0 h-3/5 w-1/2 touch-none select-none"
        style={{ touchAction: "none" }}
      />
      <div
        ref={baseRef}
        className="pointer-events-none absolute bottom-3 left-3 flex h-[112px] w-[112px] items-center justify-center rounded-full border-2 border-slate-600/60 bg-slate-950/45 backdrop-blur-sm sm:bottom-4 sm:left-4 sm:h-[128px] sm:w-[128px]"
      >
        <div className="absolute inset-0 rounded-full border border-white/5" />
        <div
          className="pointer-events-none flex h-12 w-12 items-center justify-center rounded-full border-2 border-amber-300/70 bg-amber-400/25 shadow-[0_0_18px_rgba(245,158,11,0.25)] sm:h-14 sm:w-14"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        >
          <div className="h-2 w-2 rounded-full bg-amber-200/80" />
        </div>
      </div>

      {/* Right buttons */}
      <div className="absolute bottom-3 right-3 flex items-end gap-2 sm:bottom-4 sm:right-4 sm:gap-3">
        {isSurvivor && activePerks.length > 0 && canUsePerks && <div className="absolute bottom-[92px] right-0 flex flex-col items-end gap-2">{activePerks.map((perk) => <ActionButton key={perk.id} input={input} action="ability" label={perk.name} icon={Zap} accent="blue" />)}</div>}
        {isSurvivor ? (
          <>
            <div className="flex flex-col items-center gap-2">
              <ActionButton
                input={input}
                action="run"
                label="Run"
                icon={Footprints}
                accent="blue"
                toggle
                defaultActive={input.runToggled}
                disabled={locked || playerStatus === "downed"}
              />
            </div>
            {snapshot.canInteract && (
              <ActionButton
                input={input}
                action="primary"
                label={playerStatus === "downed" ? "Recover" : (snapshot.interactionLabel || "Interact")}
                icon={playerStatus === "downed" ? Lock : Hand}
                size="lg"
                accent="amber"
              />
            )}
          </>
        ) : (
          <>
            <div className="flex flex-col items-center gap-2">
              <ActionButton
                input={input}
                action="ability"
                label={player.killerType === "infector" ? "Spore" : (player.abilityName ? player.abilityName.split(" ")[0] : "Special")}
                icon={Zap}
                size="lg"
                accent="red"
                cooldown={player.abilityCooldown > 0 ? player.abilityCooldown : 0}
                aimable={player.killerType === "infector"}
                disabled={player.abilityCooldown > 0 || (player.killerType === "infector" && player.sporeCharge <= 0)}
              />
              <ActionButton input={input} action="autoHit" label="Auto Hit" icon={Crosshair} accent="blue" toggle defaultActive={!!player.autoHit} />
            </div>
            {player.carrying && <ActionButton input={input} action="drop" label="Drop" icon={Hand} accent="amber" />}
            {snapshot.canInteract && <ActionButton input={input} action="secondary" label={snapshot.interactionLabel || "Interact"} icon={Hand} accent="amber" />}
            <ActionButton input={input} action="primary" label="Strike" icon={Swords} size="md" accent="red" />
          </>
        )}
      </div>
    </div>
  );
}