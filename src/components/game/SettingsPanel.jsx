import React from "react";
import { X, Settings, Volume2, VolumeX, Bug, BookOpen } from "lucide-react";

function ToggleRow({ icon: Icon, label, hint, value, onChange }) {
  return (
    <button
      onClick={() => onChange(!value)}
      className="flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-left transition hover:border-slate-600"
    >
      <Icon className={`h-5 w-5 ${value ? "text-amber-400" : "text-slate-500"}`} />
      <span className="flex-1">
        <span className="block text-sm font-semibold text-slate-100">{label}</span>
        <span className="block text-[11px] text-slate-400">{hint}</span>
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${
          value ? "bg-amber-400" : "bg-slate-700"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-slate-950 transition ${
            value ? "left-[22px]" : "left-0.5"
          }`}
        />
      </span>
    </button>
  );
}

export default function SettingsPanel({ settings, onChange, onClose, onTutorial, inGame }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-amber-400" />
            <h2 className="font-heading text-lg font-bold tracking-wide text-slate-100">Settings</h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 text-slate-300 transition hover:border-amber-400/60 hover:text-amber-200"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-2 p-4">
          <ToggleRow
            icon={settings.sound ? Volume2 : VolumeX}
            label="Sound & Ambient"
            hint="Synthesized heartbeat, skill-check beeps and ambient hum."
            value={settings.sound}
            onChange={(v) => onChange({ sound: v })}
          />
          <ToggleRow
            icon={Bug}
            label="Performance Overlay"
            hint="Show FPS, frame time, entity count and AI update cost during a match."
            value={settings.debug}
            onChange={(v) => onChange({ debug: v })}
          />
          {onTutorial && (
            <button
              onClick={onTutorial}
              className="flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-left transition hover:border-amber-400/50"
            >
              <BookOpen className="h-5 w-5 text-amber-400" />
              <span>
                <span className="block text-sm font-semibold text-slate-100">Open Tutorial</span>
                <span className="block text-[11px] text-slate-400">Controls, objectives and gameplay tips.</span>
              </span>
            </button>
          )}
          {inGame && (
            <p className="pt-1 text-[11px] leading-relaxed text-slate-500">
              The match is paused while this panel is open.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}