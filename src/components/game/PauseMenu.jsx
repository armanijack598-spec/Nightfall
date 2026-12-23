import React from "react";
import { Play, RotateCcw, Settings, BookOpen, LogOut, Pause } from "lucide-react";

export default function PauseMenu({ onResume, onRestart, onSettings, onTutorial, onQuit }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xs rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
        <div className="mb-3 flex items-center gap-2">
          <Pause className="h-5 w-5 text-amber-400" />
          <h2 className="font-heading text-lg font-bold tracking-wide text-slate-100">Paused</h2>
        </div>
        <div className="space-y-2">
          <button
            onClick={onResume}
            className="flex w-full items-center gap-2.5 rounded-lg bg-amber-400 px-3 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-300"
          >
            <Play className="h-4 w-4" /> Resume
          </button>
          <button
            onClick={onRestart}
            className="flex w-full items-center gap-2.5 rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-amber-400/60"
          >
            <RotateCcw className="h-4 w-4" /> Restart Match
          </button>
          <button
            onClick={onTutorial}
            className="flex w-full items-center gap-2.5 rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-amber-400/60"
          >
            <BookOpen className="h-4 w-4" /> Tutorial
          </button>
          <button
            onClick={onSettings}
            className="flex w-full items-center gap-2.5 rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-amber-400/60"
          >
            <Settings className="h-4 w-4" /> Settings
          </button>
          <button
            onClick={onQuit}
            className="flex w-full items-center gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-sm font-semibold text-red-200 transition hover:border-red-400"
          >
            <LogOut className="h-4 w-4" /> Quit to Menu
          </button>
        </div>
      </div>
    </div>
  );
}