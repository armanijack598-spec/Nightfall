import React, { useCallback, useEffect, useRef, useState } from "react";
import PerkIcon from "@/components/game/PerkIcon";
import { RotateCcw } from "lucide-react";
import { Input } from "@/game/input";
import { AudioEngine } from "@/game/audio";
import { Game } from "@/game/Game";
import MenuScreen from "@/components/game/MenuScreen";
import Hud from "@/components/game/Hud";
import TouchControls from "@/components/game/TouchControls";
import EndScreen from "@/components/game/EndScreen";
import TutorialOverlay from "@/components/game/TutorialOverlay";
import SettingsPanel from "@/components/game/SettingsPanel";
import PauseMenu from "@/components/game/PauseMenu";
import ReplayViewer from "@/components/game/ReplayViewer";
import { ALL_PERKS, ADDON_CATALOGUE, KILLER_ADDONS } from "@/game/perks";
import { getAuthoredMapCatalog } from "@/game/authoredMaps";

const DEFAULT_CONFIG = { mode: "survivor", killerType: "stalker", killerAI: "native", perks: [], addons: [], itemId: null };
const DEFAULT_SETTINGS = { sound: true, debug: false };
const SHOWCASE_COMMANDS = [
  { id:"godMode", name:"God mode", syntax:"god_mode on", description:"Survivor damage is ignored. Watch the player remain protected while the trial continues.", before:"Normal survivor damage rules", after:"Survivor is immune to hits", magnitude:5, scope:"Player survivability", mode:"survivor" },
  { id:"speedBoost", name:"Turbo movement", syntax:"speed_boost on", description:"Raises movement speed by 45%. Compare the player’s movement against the baseline arena.", before:"Standard movement speed", after:"45% faster movement", magnitude:3, scope:"Player movement", mode:"survivor" },
  { id:"superSpeed", name:"Hyper speed", syntax:"super_speed on", description:"Raises movement to 2.25× normal speed for a dramatic movement comparison.", before:"Standard movement speed", after:"2.25× movement speed", magnitude:5, scope:"Player movement", mode:"survivor" },
  { id:"oneHitDown", name:"One-hit downs", syntax:"one_hit_down on", description:"The player-controlled Killer downs healthy Survivors with one successful hit.", before:"Normal hit and health-state rules", after:"One hit downs healthy Survivors", magnitude:5, scope:"Killer attacks", mode:"killer" },
  { id:"instantActions", name:"Instant actions", syntax:"instant_actions on", description:"Greatly accelerates repairs, healing, rescues, vaults and gate actions.", before:"Normal interaction durations", after:"Interactions complete much faster", magnitude:5, scope:"All player interactions", mode:"survivor" },
  { id:"fastGens", name:"Overclocked generators", syntax:"fast_gens on", description:"Multiplies survivor generator repair speed by four while preserving the normal skill-check flow.", before:"Normal generator repair rate", after:"4× generator repair speed", magnitude:4, scope:"Generator repair", mode:"survivor" },
  { id:"noSkillChecks", name:"Skip skill checks", syntax:"no_skill_checks on", description:"Automatically passes generator skill checks so repair progress is not interrupted by timing prompts.", before:"Skill checks can interrupt repairs", after:"Skill checks automatically pass", magnitude:3, scope:"Generator skill checks", mode:"survivor" },
  { id:"revealAll", name:"Reveal the Killer", syntax:"reveal_all on", description:"Keeps the Killer visible through walls while playing Survivor, exposing the information advantage.", before:"Normal line-of-sight visibility", after:"Killer remains visible through walls", magnitude:4, scope:"Survivor information", mode:"survivor" },
  { id:"revealSurvivors", name:"Survivor radar", syntax:"reveal_survivors on", description:"Reveals all Survivors through walls while playing Killer.", before:"Normal Killer information", after:"All Survivors revealed through walls", magnitude:4, scope:"Killer information", mode:"killer" },
  { id:"noCooldowns", name:"No cooldowns", syntax:"no_cooldowns on", description:"Removes Killer attack and power cooldowns, allowing repeated ability use.", before:"Normal attack and power cooldowns", after:"Attacks and powers immediately reusable", magnitude:5, scope:"Killer abilities", mode:"killer" },
  { id:"noHookTimer", name:"Pause hook timers", syntax:"no_hook_timer on", description:"Stops hook timers from draining, demonstrating a match-wide timer override.", before:"Hook timers count down", after:"Hook timers stop draining", magnitude:4, scope:"All hooked Survivors", mode:"killer" },
  { id:"longReach", name:"Extended hitbox", syntax:"long_reach on", description:"Increases Killer strike reach and width to demonstrate a larger attack area.", before:"Standard strike reach and width", after:"Extended strike reach and width", magnitude:4, scope:"Killer attack range", mode:"killer" },
  { id:"instantGens", name:"Complete all generators", syntax:"instant_gens", description:"Instantly completes every generator and powers the exit gates. This is a one-shot world-state command.", before:"Generators incomplete; gates unpowered", after:"All generators complete; gates powered", magnitude:5, scope:"Entire objective phase", mode:"survivor" },
];
const CHEATS = [
  ["godMode", "God mode", "Ignore hits as survivor."],
  ["speedBoost", "Turbo movement", "Move 45% faster in either role."],
  ["superSpeed", "Hyper speed", "Move at 2.25× normal speed."],
  ["oneHitDown", "One-hit downs", "Your killer downs healthy survivors in one hit."],
  ["instantActions", "Instant actions", "Repair, heal, rescue, vault and gate actions become much faster."],
  ["fastGens", "Overclocked generators", "Repair generators four times faster as a survivor."],
  ["noSkillChecks", "Skip skill checks", "Automatically pass generator skill checks."],
  ["revealAll", "Reveal everything", "Keep the killer visible through walls as survivor."],
  ["revealSurvivors", "Survivor radar", "Reveal all survivors through walls when playing killer."],
  ["noCooldowns", "No cooldowns", "Remove killer attack and power cooldowns."],
  ["noHookTimer", "Pause hook timers", "Hook timers stop draining for the whole match."],
  ["longReach", "Extended hitbox", "Increase killer strike reach and width."],
];

export default function GameApp() {
  const [screen, setScreen] = useState("start");
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [matchConfig, setMatchConfig] = useState(null);
  const [runId, setRunId] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [result, setResult] = useState(null);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [paused, setPaused] = useState(false);
  const [showLoadout, setShowLoadout] = useState(false);
  const [showCheats, setShowCheats] = useState(false);
  const [showcaseIndex, setShowcaseIndex] = useState(0);
  const [showcaseAuto, setShowcaseAuto] = useState(false);
  const [showcasePace, setShowcasePace] = useState(9000);
  const [cheatFlags, setCheatFlags] = useState({});
  const [ready, setReady] = useState(false);
  const [gameError, setGameError] = useState("");
  const [allowPortrait, setAllowPortrait] = useState(false);
  const [replayData, setReplayData] = useState(null);
  const [selectedReplay, setSelectedReplay] = useState(0);
  const replayFileRef = useRef(null);

  const canvasRef = useRef(null);
  const gameRef = useRef(null);
  const inputRef = useRef(null);
  const audioRef = useRef(null);

  // one-time setup: settings + input + audio
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("nightfall:settings");
      if (raw) {
        const parsed = JSON.parse(raw);
        setSettings((prev) => ({
          ...prev,
          sound: parsed.sound !== false,
          debug: !!parsed.debug,
        }));
      }
    } catch (e) {
      // ignore storage errors
    }
    inputRef.current = new Input();
    audioRef.current = new AudioEngine();
    setReady(true);
    return () => {
      if (audioRef.current) audioRef.current.dispose();
      if (inputRef.current) inputRef.current.detach();
    };
  }, []);

  const updateSettings = useCallback((patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem("nightfall:settings", JSON.stringify(next));
      } catch (e) {
        // ignore
      }
      return next;
    });
  }, []);

  // Start directly from the prebuilt permanent-map catalogue; no loading state or overlay.
  useEffect(() => {
    if (screen !== "game" && screen !== "showcase") return;
    const canvas = canvasRef.current;
    const input = inputRef.current;
    const audio = audioRef.current;
    if (!canvas || !input || !audio || !matchConfig) return;
    let cancelled = false;
    let game = null;
    setGameError("");

    try {
      audio.init();
      audio.setEnabled(settings.sound);
      game = new Game({
        canvas, config: matchConfig, input, audio, settings,
        onSnapshot: (snap) => { if (!cancelled) setSnapshot(snap); },
        onEnd: (res) => {
          if (cancelled) return;
          if (game.recorderInvincibilityActive) {
            game.cheats.godMode = false;
            game.recorderInvincibilityActive = false;
            if (window.__NIGHTFALL_CI__) window.__NIGHTFALL_RECORDER_INVINCIBILITY__ = false;
          }
          if (window.__NIGHTFALL_CI__) { window.__NIGHTFALL_RESULT__ = res; window.__NIGHTFALL_DONE__ = true; }
          setResult(res);
          setPaused(false);
          if (screen !== "showcase") setScreen("ended");
        },
      });
      gameRef.current = game;
      if (screen === "showcase") {
        const demo = SHOWCASE_COMMANDS[showcaseIndex];
        if (demo?.id) game.setCheat(demo.id, true);
      }
      if (window.__NIGHTFALL_CI__ && window.__NIGHTFALL_RECORDER_INVINCIBILITY_REQUESTED__) {
        game.cheats.godMode = true;
        game.recorderInvincibilityActive = true;
        game.recorderInvincibilityStatus = game.playerSurvivor?.status || "healthy";
        window.__NIGHTFALL_RECORDER_INVINCIBILITY__ = true;
      }
      if (window.__NIGHTFALL_CI__) {
        window.__NIGHTFALL_GAME__ = game;
        window.__NIGHTFALL_READY__ = true;
      }
      game.start();
    } catch (error) {
      console.error("Nightfall failed to initialize the match:", error);
      if (!cancelled) setGameError(error?.message || "The arena could not be initialized.");
    }

    return () => {
      cancelled = true;
      if (game?.recorderInvincibilityActive) {
        game.cheats.godMode = false;
        game.recorderInvincibilityActive = false;
        if (window.__NIGHTFALL_CI__) window.__NIGHTFALL_RECORDER_INVINCIBILITY__ = false;
      }
      game?.destroy();
      if (window.__NIGHTFALL_CI__) window.__NIGHTFALL_GAME__ = null;
      if (gameRef.current === game) gameRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, runId, showcaseIndex]);

  // live settings
  useEffect(() => {
    if (audioRef.current) audioRef.current.setEnabled(settings.sound);
    if (gameRef.current) gameRef.current.setSettings(settings);
  }, [settings]);

  // pause while overlays are open
  useEffect(() => {
    if (gameRef.current) gameRef.current.setPaused(paused || showSettings || showTutorial || showLoadout || showCheats);
  }, [paused, showSettings, showTutorial, showLoadout, showCheats, screen, runId]);

  // Escape toggles pause during a match
  useEffect(() => {
    if (screen !== "game") return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (showSettings || showTutorial || showLoadout || showCheats) {
          setShowSettings(false);
          setShowTutorial(false);
          setShowLoadout(false);
          setShowCheats(false);
        } else {
          setPaused((p) => !p);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, showSettings, showTutorial, showLoadout, showCheats]);

  useEffect(() => {
    if (screen !== "game" || matchConfig?.simulationAI) return;
    const onHidden=()=>{ if(document.hidden) setPaused(true); };
    document.addEventListener("visibilitychange",onHidden);
    return ()=>document.removeEventListener("visibilitychange",onHidden);
  }, [screen, matchConfig]);

  const startMatch = useCallback((cfg) => {
    if (!cfg) return;
    inputRef.current?.reset();
    if (inputRef.current) inputRef.current.autoHit = false;
    const audio = audioRef.current;
    if (audio) {
      audio.init();
      audio.uiConfirm();
    }
    // Keep automated CI/training launches intact; isolate only human Play Match.
    const automatedMatch = Boolean(cfg?.simulationAI || cfg?.rlTraining || cfg?.recorderTesting);
    const nextConfig = automatedMatch
      ? { ...cfg }
      : {
          ...cfg,
          playMatch: true,
          simulationAI: false,
          rlTraining: false,
          recorderTesting: false,
          ppoOpponent: cfg?.mode === "survivor" && cfg?.killerAI === "ppo",
        };
    setMatchConfig(nextConfig);
    setConfig(nextConfig);
    setSnapshot(null);
    setResult(null);
    setPaused(false);
    setShowLoadout(false);
    setShowCheats(false);
    setCheatFlags({});
    setShowSettings(false);
    setShowTutorial(false);
    setScreen("game");
    setRunId((r) => r + 1);
  }, []);

  // CI-only entry point: launch a real, AI-controlled match directly in the game UI.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!ready || params.get("ciMatch") !== "1" || window.__NIGHTFALL_CI_STARTED__) return;
    window.__NIGHTFALL_CI__ = true;
    window.__NIGHTFALL_CI_STARTED__ = true;
    const index = Math.max(1, Number(params.get("index")) || 1);
    const matchPlan = [
      { mode: "survivor", killerType: "trapper", simulationBalance: "survivor_favored" },
      { mode: "survivor", killerType: "stalker", simulationBalance: "killer_favored" },
      { mode: "killer", killerType: "stalker" },
      { mode: "killer", killerType: "trapper" },
      { mode: "killer", killerType: "infector" },
    ];
    const plan = matchPlan[(index - 1) % matchPlan.length];
    // Only the first, expected-escape recording receives temporary protection.
    window.__NIGHTFALL_RECORDER_INVINCIBILITY_REQUESTED__ = index === 1;
    startMatch({ ...plan, perks: [], addons: [], killerAddons: [], simulationAI: true, recorderTesting: true });
  }, [ready, startMatch]);

  const launchShowcase = useCallback(() => {
    const first = SHOWCASE_COMMANDS[0];
    setShowcaseIndex(0);
    setShowcaseAuto(false);
    setCheatFlags({});
    setMatchConfig({ mode:first.mode, killerType:config.killerType || "stalker", perks:[], addons:[], killerAddons:[], simulationAI:true });
    setSnapshot(null); setResult(null); setPaused(false); setShowSettings(false); setShowTutorial(false);
    setScreen("showcase"); setRunId((r)=>r+1);
  }, [config.killerType]);

  const selectShowcaseCommand = useCallback((nextIndex) => {
    const safeIndex = Math.max(0, Math.min(SHOWCASE_COMMANDS.length - 1, nextIndex));
    const demo = SHOWCASE_COMMANDS[safeIndex];
    setShowcaseIndex(safeIndex);
    setCheatFlags({});
    setSnapshot(null); setResult(null); setPaused(false);
    setMatchConfig({ mode:demo.mode, killerType:config.killerType || "stalker", perks:[], addons:[], killerAddons:[], simulationAI:true });
    setRunId((r)=>r+1);
  }, [config.killerType]);

  useEffect(() => {
    if (screen !== "showcase" || !showcaseAuto) return;
    const timer = window.setTimeout(() => {
      if (showcaseIndex >= SHOWCASE_COMMANDS.length - 1) setShowcaseAuto(false);
      else selectShowcaseCommand(showcaseIndex + 1);
    }, showcasePace);
    return () => window.clearTimeout(timer);
  }, [screen, showcaseAuto, showcaseIndex, showcasePace, selectShowcaseCommand]);

  const playNewArena = useCallback(() => {
    if (!matchConfig || !result) return;
    const alternatives = getAuthoredMapCatalog().filter(map => map.id !== result.mapId);
    const next = alternatives[Math.floor(Math.random() * alternatives.length)];
    startMatch({ ...matchConfig, mapId: next?.id || result.mapId });
  }, [matchConfig, result, startMatch]);

  const quitToMenu = useCallback(() => {
    setScreen("menu");
    setPaused(false);
    setShowLoadout(false);
    setShowCheats(false);
    setSnapshot(null);
    setResult(null);
    setShowSettings(false);
    setShowTutorial(false);
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-slate-950 font-body text-slate-100">
      {screen === "start" && (
        <div className="relative flex h-full w-full flex-col items-center justify-center overflow-y-auto bg-slate-950 px-5 py-8 text-slate-100">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(185,28,28,0.25),transparent_55%),radial-gradient(ellipse_at_85%_100%,rgba(139,92,246,0.14),transparent_50%)]" />
          <div className="relative w-full max-w-3xl text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-red-300">Asymmetrical Horror Survival</p>
            <h1 className="mt-3 font-heading text-5xl font-black tracking-[0.12em] sm:text-7xl">NIGHT<span className="text-red-500">FALL</span></h1>
            <p className="mt-2 text-xs font-semibold uppercase tracking-[0.45em] text-amber-300">The Last Circuit</p>
            <h2 className="mt-12 text-sm font-black uppercase tracking-[0.3em] text-slate-300">Choose your side</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <button onClick={() => { setConfig({ ...config, mode: "survivor", perks: [], addons: [] }); setScreen("menu"); }} className="rounded-2xl border border-emerald-400/50 bg-emerald-950/35 p-6 text-left transition hover:border-emerald-300 hover:bg-emerald-900/35">
                <div className="text-2xl font-black text-emerald-200">Survivor</div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">Work with the team, repair generators, outlast the Killer and find a way out.</p>
                <span className="mt-5 inline-block text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300">Prepare to survive →</span>
              </button>
              <button onClick={() => { setConfig({ ...config, mode: "killer", perks: [], addons: [] }); setScreen("menu"); }} className="rounded-2xl border border-red-500/50 bg-red-950/35 p-6 text-left transition hover:border-red-300 hover:bg-red-900/35">
                <div className="text-2xl font-black text-red-200">Killer</div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">Track the team, control the arena and stop every escape.</p>
                <span className="mt-5 inline-block text-[10px] font-black uppercase tracking-[0.2em] text-red-300">Choose your prey →</span>
              </button>
            </div>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button onClick={() => replayFileRef.current?.click()} className="rounded-xl border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-xs font-black uppercase tracking-wider text-amber-200">Import match replays</button>
              <button onClick={launchShowcase} className="rounded-xl border border-fuchsia-400/50 bg-fuchsia-500/10 px-4 py-3 text-xs font-black uppercase tracking-wider text-fuchsia-200">Command showcase / Debug world</button>
              {replayData && <button onClick={() => setScreen("replay-list")} className="rounded-xl border border-slate-700 px-4 py-3 text-xs font-bold text-slate-200">Open replay library</button>}
              <input ref={replayFileRef} type="file" accept=".json,application/json" multiple className="hidden" onChange={async (event) => {
                const files = Array.from(event.target.files || []);
                if (!files.length) return;
                try {
                  const imported = [];
                  for (const file of files) {
                    if (file.size > 2 * 1024 * 1024) throw new Error(file.name + " is too large. Unzip the new replay pack and select individual match JSON files. The old combined 11 MB file is not supported on mobile.");
                    const parsed = JSON.parse(await file.text());
                    let matches = [];
                    if (parsed.format === "nightfall-replay-match-v1" && parsed.match) matches = [parsed.match];
                    else if (parsed.format === "nightfall-replay-v1" && Array.isArray(parsed.matches)) matches = parsed.matches;
                    else throw new Error(file.name + " is not a supported Nightfall replay file.");
                    for (const match of matches) {
                      if (!Array.isArray(match.frames) || !match.frames.length || match.frames.length > 1000 || !match.map) throw new Error(file.name + " contains invalid or oversized replay data.");
                      if (!Number.isFinite(match.map.width) || !Number.isFinite(match.map.height) || match.map.width > 200 || match.map.height > 200) throw new Error(file.name + " has an invalid map size.");
                      imported.push(match);
                    }
                  }
                  setReplayData((previous) => {
                    const byId = new Map((previous?.matches || []).map((match) => [match.match, match]));
                    for (const match of imported) byId.set(match.match, match);
                    return { format: "nightfall-replay-v1", matches: Array.from(byId.values()).sort((a, b) => a.match - b.match) };
                  });
                  setScreen("replay-list");
                } catch (error) {
                  window.alert(error.message || "Could not read those replay files.");
                }
                event.target.value = "";
              }} />
            </div>
          </div>
        </div>
      )}

      {screen === "replay-list" && replayData && (
        <div className="h-full w-full overflow-y-auto bg-slate-950 p-4 text-slate-100">
          <div className="mx-auto max-w-3xl">
            <div className="mb-4 flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Recorded matches</p><h1 className="text-2xl font-black">Replay Library</h1><p className="text-xs text-slate-400">{replayData.matches.length} matches · select one to watch</p></div><button onClick={() => setScreen("start")} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">Back</button></div>
            <div className="grid gap-2 sm:grid-cols-2">
              {replayData.matches.map((match, index) => <button key={match.match || index} onClick={() => { setSelectedReplay(index); setScreen("replay"); }} className="rounded-xl border border-slate-800 bg-slate-900 p-3 text-left hover:border-amber-400/60"><div className="flex items-center justify-between"><span className="font-bold">Match {match.match || index + 1}</span><span className="text-[10px] uppercase text-amber-300">{match.killer}</span></div><p className="mt-1 text-xs text-slate-400">{match.mode} mode · {match.result?.outcome || "Recorded"}</p><p className="mt-2 text-[10px] text-slate-500">{match.frames?.length || 0} frames · {(match.events || []).length} events</p></button>)}
            </div>
          </div>
        </div>
      )}

      {screen === "replay" && replayData?.matches?.[selectedReplay] && (
        <ReplayViewer replay={replayData.matches[selectedReplay]} onBack={() => setScreen("replay-list")} />
      )}

      {screen === "menu" && (
        <MenuScreen
          config={config}
          setConfig={setConfig}
          onStart={startMatch}
          onTutorial={() => setShowTutorial(true)}
          onSettings={() => setShowSettings(true)}
        />
      )}

      {(screen === "game" || screen === "showcase") && (
        <div className="relative h-full w-full overflow-hidden">
          <canvas
            ref={canvasRef}
            className="absolute inset-0 block h-full w-full touch-none select-none"
            style={{ touchAction: "none" }}
          />
          {screen === "showcase" && <div className="absolute inset-0 z-40 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
            <div className="pointer-events-auto flex items-start justify-between gap-3">
              <div className="rounded-xl border border-fuchsia-400/40 bg-slate-950/90 p-3 shadow-xl backdrop-blur-md max-w-[min(620px,78vw)]">
                <div className="text-[9px] font-black uppercase tracking-[.28em] text-fuchsia-300">NIGHTFALL · ISOLATED DEBUG WORLD</div>
                <div className="mt-1 text-xl font-black uppercase tracking-wider text-white sm:text-2xl">{SHOWCASE_COMMANDS[showcaseIndex].name}</div>
                <code className="mt-1 inline-block rounded bg-slate-800 px-2 py-1 text-[10px] text-fuchsia-200">{SHOWCASE_COMMANDS[showcaseIndex].syntax}</code>
                <p className="mt-2 text-[10px] leading-relaxed text-slate-300 sm:text-xs">{SHOWCASE_COMMANDS[showcaseIndex].description}</p>
              </div>
              <button onClick={quitToMenu} className="rounded-lg border border-slate-500/60 bg-slate-950/90 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-100">Exit lab</button>
            </div>
            <div className="pointer-events-auto mx-auto w-full max-w-3xl rounded-xl border border-slate-600/60 bg-slate-950/95 p-3 shadow-2xl backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><div className="text-[9px] uppercase tracking-widest text-slate-400">COMMAND {String(showcaseIndex+1).padStart(2,"0")} / {SHOWCASE_COMMANDS.length} · CLEAN RESET PER DEMO</div><div className="mt-1 text-xs font-bold text-white">Before: <span className="font-normal text-slate-300">{SHOWCASE_COMMANDS[showcaseIndex].before}</span></div><div className="mt-1 text-xs font-bold text-fuchsia-200">After: <span className="font-normal text-slate-200">{SHOWCASE_COMMANDS[showcaseIndex].after}</span></div></div>
                <div className="min-w-32"><div className="text-[9px] uppercase tracking-widest text-slate-400">Change magnitude</div><div className="mt-1 flex gap-1">{[1,2,3,4,5].map(n=><i key={n} className={`h-2 flex-1 rounded-sm ${n<=SHOWCASE_COMMANDS[showcaseIndex].magnitude?"bg-fuchsia-400":"bg-slate-700"}`}/>)}</div><div className="mt-1 text-[10px] text-slate-400">{SHOWCASE_COMMANDS[showcaseIndex].magnitude}/5 · {SHOWCASE_COMMANDS[showcaseIndex].scope}</div></div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
                <button disabled={showcaseIndex===0} onClick={()=>selectShowcaseCommand(showcaseIndex-1)} className="rounded border border-slate-700 px-3 py-2 text-[10px] font-bold text-slate-200 disabled:opacity-30">← PREVIOUS</button>
                <button onClick={()=>setShowcaseAuto(v=>!v)} className="rounded border border-fuchsia-400/60 bg-fuchsia-500/15 px-3 py-2 text-[10px] font-black text-fuchsia-100">{showcaseAuto?"PAUSE":"SLOW AUTO-PLAY"}</button>
                <button disabled={showcaseIndex===SHOWCASE_COMMANDS.length-1} onClick={()=>selectShowcaseCommand(showcaseIndex+1)} className="rounded border border-slate-700 px-3 py-2 text-[10px] font-bold text-slate-200 disabled:opacity-30">NEXT COMMAND →</button>
                <label className="ml-auto text-[9px] uppercase tracking-wider text-slate-400">Pace <select value={showcasePace} onChange={e=>setShowcasePace(Number(e.target.value))} className="ml-2 rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100"><option value={14000}>Very slow</option><option value={9000}>Slow</option><option value={5000}>Normal</option></select></label>
              </div>
              <div className="mt-3 h-1 overflow-hidden rounded bg-slate-800"><div className="h-full bg-fuchsia-400 transition-all" style={{width:`${(showcaseIndex+1)/SHOWCASE_COMMANDS.length*100}%`}}/></div>
            </div>
          </div>}
          {gameError && (
            <div className="absolute inset-0 z-[80] flex items-center justify-center bg-slate-950/90 p-6 text-center">
              <div className="max-w-sm rounded-2xl border border-red-500/40 bg-slate-900/95 p-6 shadow-2xl">
                <p className="text-xs font-black uppercase tracking-[0.25em] text-red-300">Match could not start</p>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">{gameError}</p>
                <button onClick={quitToMenu} className="mt-5 rounded-lg border border-slate-600 px-4 py-2 text-xs font-bold">Return to menu</button>
              </div>
            </div>
          )}
          {screen === "game" && <Hud
            snapshot={snapshot}
            settings={settings}
            onPause={() => setPaused(true)}
            onLoadout={() => setShowLoadout((v) => !v)}
            onToggleDebug={() => updateSettings({ debug: !settings.debug })}
            onCheats={() => setShowCheats((v) => !v)}
          />}
          {screen === "game" && ready && inputRef.current && snapshot && (
            <TouchControls input={inputRef.current} snapshot={snapshot} />
          )}
          {screen === "game" && showCheats && <div className="absolute inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4" onClick={() => setShowCheats(false)}><div className="w-full max-w-md rounded-xl border border-fuchsia-500/40 bg-slate-950/95 p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}><div className="mb-3 flex items-center justify-between"><div><h2 className="text-sm font-black uppercase tracking-widest text-fuchsia-300">NIGHTFALL cheat console</h2><p className="mt-1 text-[10px] text-slate-500">Local match modifiers · no effect on other players</p></div><button onClick={() => setShowCheats(false)} className="rounded border border-slate-700 px-3 py-1 text-xs">Close</button></div><div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{CHEATS.map(([id, name, desc]) => <button key={id} onClick={() => { const next = !cheatFlags[id]; setCheatFlags((prev) => ({ ...prev, [id]: next })); gameRef.current?.setCheat(id, next); }} className={`rounded-lg border p-2 text-left transition ${cheatFlags[id] ? "border-fuchsia-400/70 bg-fuchsia-500/15" : "border-slate-800 bg-slate-900/80"}`}><div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-slate-100">{name}</span><span className={`rounded px-1.5 py-0.5 text-[9px] font-black ${cheatFlags[id] ? "bg-fuchsia-400 text-slate-950" : "bg-slate-800 text-slate-400"}`}>{cheatFlags[id] ? "ON" : "OFF"}</span></div><p className="mt-1 text-[10px] leading-relaxed text-slate-400">{desc}</p></button>)}</div><button onClick={() => { gameRef.current?.setCheat("instantGens", true); }} className="mt-3 w-full rounded-lg border border-amber-400/50 bg-amber-500/10 px-3 py-2 text-xs font-black uppercase tracking-wider text-amber-200">Complete all generators + power gates</button><button onClick={() => { CHEATS.forEach(([id]) => gameRef.current?.setCheat(id, false)); setCheatFlags({}); }} className="mt-2 w-full rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300">Disable all toggles</button></div></div>}
          {screen === "game" && showLoadout && <div className="absolute inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/75 p-4 pt-16" onClick={() => setShowLoadout(false)}><div className="w-full max-w-lg rounded-xl border border-amber-400/40 bg-slate-950/95 p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}><div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-black uppercase tracking-widest text-amber-300">Loadout reference</h2><button onClick={() => setShowLoadout(false)} className="rounded border border-slate-700 px-3 py-1 text-xs">Close</button></div><div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{(matchConfig?.perks || []).map((id) => { const p = ALL_PERKS.find((x) => x.id === id); return p ? <div key={id} className="rounded-lg border border-slate-800 bg-slate-900/80 p-2"><div className="flex items-center gap-2 text-xs font-bold text-slate-100"><PerkIcon id={p.id} className="h-10 w-10" />{p.name}</div><p className="mt-1 whitespace-pre-line text-[10px] leading-relaxed text-slate-400">{p.description}</p></div> : null; })}{(matchConfig?.addons || []).map((id) => { const a = ADDON_CATALOGUE.find((x) => x.id === id); return a ? <div key={id} className="rounded-lg border border-cyan-900/70 bg-slate-900/80 p-2"><div className="text-xs font-bold text-cyan-200">{a.name}</div><p className="mt-1 whitespace-pre-line text-[10px] leading-relaxed text-slate-400">{a.description}</p></div> : null; })}{(matchConfig?.killerAddons || []).map((id) => { const a = KILLER_ADDONS.find((x) => x.id === id); return a ? <div key={id} className="rounded-lg border border-cyan-900/70 bg-slate-900/80 p-2"><div className="text-xs font-bold text-cyan-200">{a.name}</div><p className="mt-1 whitespace-pre-line text-[10px] leading-relaxed text-slate-400">{a.description}</p></div> : null; })}</div><p className="mt-3 text-[9px] text-slate-500">The match is paused while this reference is open.</p></div></div>}
          {screen === "game" && paused && !showSettings && !showTutorial && (
            <PauseMenu
              onResume={() => setPaused(false)}
              onRestart={() => startMatch(matchConfig)}
              onSettings={() => setShowSettings(true)}
              onTutorial={() => setShowTutorial(true)}
              onQuit={quitToMenu}
            />
          )}
        </div>
      )}

      {screen === "ended" && result && (
        <EndScreen result={result} onPlayAgain={() => startMatch({ ...matchConfig, mapId: result.mapId || matchConfig?.mapId })} onNewArena={playNewArena} onMenu={quitToMenu} />
      )}

      {showTutorial && <TutorialOverlay onClose={() => setShowTutorial(false)} />}
      {showSettings && (
        <SettingsPanel
          settings={settings}
          onChange={updateSettings}
          onClose={() => setShowSettings(false)}
          onTutorial={() => {
            setShowSettings(false);
            setShowTutorial(true);
          }}
          inGame={screen === "game" || screen === "showcase"}
        />
      )}

      {/* Portrait orientation hint (small screens only) */}
      {!allowPortrait && <div className="rotate-hint fixed inset-0 z-[60] flex-col items-center justify-center gap-3 bg-slate-950/95 p-6 text-center text-slate-200">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-400/10 text-amber-300">
          <RotateCcw className="h-7 w-7" />
        </div>
        <div className="font-heading text-xl font-bold tracking-wide text-amber-200">Rotate to Landscape</div>
        <p className="max-w-xs text-xs leading-relaxed text-slate-400">
          NIGHTFALL is built for landscape play. Turn your device sideways to enter the circuit.
        </p>
        <button type="button" onClick={() => setAllowPortrait(true)} className="rounded-xl border border-amber-400/50 px-5 py-2 text-sm font-bold text-amber-200">
          Play anyway
        </button>
      </div>}
    </div>
  );
}