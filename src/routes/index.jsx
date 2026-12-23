import { createFileRoute } from "@tanstack/react-router";
import GameApp from "@/components/game/GameApp";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "NIGHTFALL: The Last Circuit" },
      {
        name: "description",
        content:
          "A mobile-first 2D asymmetrical horror survival game. Play a survivor or the killer across a compact map of generators, pallets, windows and exit gates.",
      },
      { name: "theme-color", content: "#020617" },
    ],
  }),
  component: GameApp,
});