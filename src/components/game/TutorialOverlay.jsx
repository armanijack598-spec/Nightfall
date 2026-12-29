import React from "react";
import { X, BookOpen, User, Skull, Wrench, HeartPulse, Eye, ShieldAlert } from "lucide-react";

function Section({ icon: Icon, title, color, children }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
      <div className={`mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-widest ${color}`}>
        <Icon className="h-4 w-4" /> {title}
      </div>
      <div className="space-y-1.5 text-[12px] leading-relaxed text-slate-300">{children}</div>
    </div>
  );
}

export default function TutorialOverlay({ onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-amber-400" />
            <h2 className="font-heading text-lg font-bold tracking-wide text-slate-100">How to Survive the Night</h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 text-slate-300 transition hover:border-amber-400/60 hover:text-amber-200"
            aria-label="Close tutorial"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-3 overflow-y-auto p-4 md:grid-cols-2">
          <Section icon={User} title="Playing a Survivor" color="text-amber-300">
            <p>
              You and three AI survivors must repair <strong className="text-slate-100">5 generators</strong> to power
              the two exit gates, then open a gate and walk out.
            </p>
            <p>
              <strong className="text-slate-100">Move:</strong> joystick or WASD/Arrows. <strong className="text-slate-100">Run:</strong>{" "}
              tap Run to toggle sprint, or hold Shift on keyboard. <strong className="text-slate-100">Interact:</strong> use the contextual Interact button when it appears (Space/E).
            </p>
            <p>
              Hold Interact at a generator to repair. Random <strong className="text-slate-100">skill checks</strong>{" "}
              appear — tap Interact while the needle is in the green zone. Missing causes an explosion, loses progress
              and alerts the killer.
            </p>
            <p>
              Pallets: press Interact near a standing pallet to drop it — it stuns the killer if they are close. Vault
              downed pallets and glowing blue windows to escape chases. Lockers hide you from sight, but the killer can
              check them.
            </p>
            <p>
              Injured survivors can heal by holding Interact while standing still. Downed survivors can crawl and hold
              Interact to recover. Rescued survivors are injured — heal up!
            </p>
          </Section>

          <Section icon={Skull} title="Playing the Killer" color="text-red-400">
            <p>
              Hunt four AI survivors. Down them with two strikes, pick them up, and hang them on hooks. Survivors die
              after three hook stages. <strong className="text-slate-100">Sacrifice 3 or more</strong> to win.
            </p>
            <p>
              <strong className="text-slate-100">Strike:</strong> Space or the red button. <strong className="text-slate-100">Interact:</strong>{" "}
              E or the Interact button (pick up, hook, break pallets, damage generators, open lockers).
            </p>
            <p>
              <strong className="text-slate-100">Ability:</strong> Q or the blue button. The Stalker has two independently recharging Shadow Rush charges. Q rushes toward a target; C or the Dash button uses a charge for non-attacking mobility. Steer slightly with movement controls. The Trapper places bear traps near generators, pallets and windows — triggered traps
              injure and pin survivors. The Infector fires slow spore shots that fill an infection meter; infection fades after a long break from further hits. At 100%, the Survivor becomes implanted and must search a Removal Station. Hooks remain a separate objective.
            </p>
            <p>
              Sound pings show generator explosions, vaults, pallets and other noise. Break dropped pallets to keep
              pressure on, and watch the exit gates once all generators are repaired.
            </p>
          </Section>

          <Section icon={Wrench} title="Generators, Gates & Hooks" color="text-sky-300">
            <p>Each generator fills as survivors hold Interact. More survivors repair faster per second, but with diminishing returns.</p>
            <p>Skill-check failures and killer kicks cause generators to regress. When all 5 are repaired, both gates become powered.</p>
            <p>Hold Interact at a powered gate to open it. Opening takes time — the killer is alerted when a gate opens. The Endgame Collapse begins when the gates are powered and sacrifices any Survivors still in the trial after 2 minutes.</p>
            <p>Hooked survivors enter stage 1 (38s). If not rescued, they move to stage 2 — keep tapping Interact to struggle; the timer drains faster if you stop. A third hook sacrifices them.</p>
          </Section>

          <Section icon={Eye} title="AI, Perks & Tips" color="text-emerald-300">
            <p>
              AI survivors have distinct styles: <strong className="text-slate-100">Cautious</strong> (hides and plays safe),{" "}
              <strong className="text-slate-100">Aggressive</strong> (loops and bold rescues),{" "}
              <strong className="text-slate-100">Objective-Focused</strong> (lives on generators) and{" "}
              <strong className="text-slate-100">Team-Oriented</strong> (rescues, heals and shares killer sightings).
            </p>
            <p>They only react to what they see or hear — line of sight, sound, and team callouts.</p>
            <p>Pick up to four perks before the match. Active survivor perks have dedicated touch buttons or keys 1 (Dead Hard), 2 (Clairvoyance), and 3 (Wiretap). Q activates the first ready equipped ability.</p>
            <p className="flex items-start gap-1.5 text-amber-200/90">
              <HeartPulse className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Heartbeat audio and a red screen pulse mean the killer is close. Break line of sight to lose them.
            </p>
          </Section>

          <div className="md:col-span-2">
            <Section icon={ShieldAlert} title="Quick Reference" color="text-slate-300">
              <div className="grid gap-2 text-[11px] sm:grid-cols-2">
                <div>
                  <span className="font-bold text-amber-300">Survivor:</span> Repair → Skill checks → Rescue → Heal →
                  Drop pallets → Vault windows → Hide → Open gates → Escape.
                </div>
                <div>
                  <span className="font-bold text-red-300">Killer:</span> Patrol → Investigate noise → Chase → Strike →
                  Pick up → Hook → Break pallets → Damage generators → Defend gates.
                </div>
              </div>
            </Section>
          </div>
        </div>

        <div className="border-t border-slate-800 px-4 py-3">
          <button
            onClick={onClose}
            className="w-full rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-amber-300"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}