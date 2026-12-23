import React, { useEffect, useMemo, useRef, useState } from "react";

function formatTime(seconds) {
  const value = Math.floor(seconds || 0);
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

export default function ReplayViewer({ replay, onBack }) {
  const canvasRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const frames = replay?.frames || [];
  const duration = frames.length ? frames[frames.length - 1].t : 0;
  const events = useMemo(() => replay?.events || [], [replay]);

  useEffect(() => { setTime(0); setPlaying(false); }, [replay]);

  useEffect(() => {
    if (!playing) return undefined;
    let raf = 0;
    let previous = 0;
    const tick = (now) => {
      if (!previous) previous = now;
      const delta = Math.min(0.1, (now - previous) / 1000);
      previous = now;
      setTime((current) => {
        const next = current + delta * speed;
        if (next >= duration) { setPlaying(false); return duration; }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, duration]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !replay?.map || !frames.length) return;
    const ctx = canvas.getContext("2d");
    const { width, height, grid } = replay.map;
    const tile = 16;
    canvas.width = width * tile;
    canvas.height = height * tile;
    ctx.fillStyle = "#0b1220";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const cell = grid[y * width + x];
      ctx.fillStyle = cell === 1 ? "#26354d" : cell === 3 ? "#66503a" : cell === 2 ? "#25617a" : cell === 4 ? "#334155" : ((x + y) % 2 ? "#111c2c" : "#0e1928");
      ctx.fillRect(x * tile, y * tile, tile - 1, tile - 1);
    }
    const right = frames.findIndex((f) => f.t >= time);
    const b = right < 0 ? frames[frames.length - 1] : frames[right];
    const a = right <= 0 ? b : frames[right - 1];
    const mix = a === b ? 0 : Math.max(0, Math.min(1, (time - a.t) / (b.t - a.t || 1)));
    const lerp = (x, y) => x + (y - x) * mix;
    const drawActor = (actor, color, radius, label) => {
      if (!actor) return;
      ctx.beginPath(); ctx.arc(actor.x, actor.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = "#e2e8f0"; ctx.stroke();
      ctx.fillStyle = "#f8fafc"; ctx.font = "10px sans-serif";
      ctx.fillText(label, actor.x + 10, actor.y - 8);
    };
    const previousSurvivors = new Map((a.survivors || []).map((s) => [s.id, s]));
    for (const survivor of b.survivors || []) {
      const old = previousSurvivors.get(survivor.id) || survivor;
      const current = { ...survivor, x: lerp(old.x, survivor.x), y: lerp(old.y, survivor.y) };
      const colors = { healthy: "#22c55e", injured: "#f59e0b", downed: "#fb923c", hooked: "#ef4444", carried: "#f97316", escaped: "#38bdf8", sacrificed: "#64748b" };
      drawActor(current, colors[current.status] || "#a3a3a3", 7, current.name);
    }
    const oldKiller = a.killer || b.killer;
    const killer = { ...b.killer, x: lerp(oldKiller.x, b.killer.x), y: lerp(oldKiller.y, b.killer.y) };
    drawActor(killer, "#ef4444", 9, replay.killer.toUpperCase());
    for (const gen of b.generators || []) {
      const def = (replay.map.layout?.generators || [])[Number(String(gen.id).replace("g", ""))];
      if (!def) continue;
      const x = (def.x + 0.5) * 32, y = (def.y + 0.5) * 32;
      ctx.fillStyle = gen.repaired ? "#22c55e" : "#eab308";
      ctx.fillRect(x - 5, y - 5, 10, 10);
    }
    ctx.fillStyle = "rgba(2,6,23,.8)";
    ctx.fillRect(8, 8, 150, 24);
    ctx.fillStyle = "#e2e8f0"; ctx.font = "12px sans-serif";
    ctx.fillText(`Generators: ${b.gensDone}/5`, 16, 24);
  }, [replay, frames, time]);

  const jumpToEvent = (event) => { setTime(event.t); setPlaying(false); };

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-slate-950 p-3 text-slate-100 sm:p-5">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><div className="text-[10px] font-bold uppercase tracking-[.25em] text-amber-300">Match Replay · Match {replay.match}</div><h1 className="text-xl font-black">{replay.mode === "killer" ? "Killer POV simulation" : "Survivor POV simulation"} · {replay.killer}</h1><p className="text-xs text-slate-400">{replay.result?.outcome || "Recorded match"} · {formatTime(duration)} recorded</p></div>
          <button onClick={onBack} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold">Back</button>
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
          <canvas ref={canvasRef} className="block h-auto max-h-[58vh] w-full object-contain" style={{ imageRendering: "pixelated" }} />
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setPlaying((v) => !v)} className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-black text-slate-950">{playing ? "Pause" : "Play"}</button>
            <button onClick={() => { setTime(0); setPlaying(false); }} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">Restart</button>
            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs"><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select>
            <span className="ml-auto font-mono text-xs text-slate-300">{formatTime(time)} / {formatTime(duration)}</span>
          </div>
          <input aria-label="Replay timeline" type="range" min="0" max={Math.max(duration, 0.01)} step="0.1" value={Math.min(time, duration)} onChange={(e) => { setTime(Number(e.target.value)); setPlaying(false); }} className="mt-3 w-full accent-amber-400" />
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
          <h2 className="mb-2 text-xs font-black uppercase tracking-wider text-slate-300">Match events</h2>
          {events.length ? <div className="max-h-44 space-y-1 overflow-y-auto">{events.map((event, index) => <button key={index} onClick={() => jumpToEvent(event)} className="flex w-full items-start gap-3 rounded px-2 py-1 text-left text-xs hover:bg-slate-800"><span className="shrink-0 font-mono text-amber-300">{formatTime(event.t)}</span><span className="text-slate-300">{event.text}</span></button>)}</div> : <p className="text-xs text-slate-500">No event messages were captured for this match.</p>}
        </div>
      </div>
    </div>
  );
}
