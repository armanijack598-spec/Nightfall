import React from "react";
import { getPerkArt } from "@/game/perkArt";

export default function PerkIcon({ id, name, className = "" }) {
  const src = getPerkArt(id);
  // Do not silently recycle another perk's picture when new perks are added.
  if (!src) return <span className={className} role="img" aria-label={name || "Perk artwork unavailable"}>?</span>;
  return <img src={src} alt={name || ""} className={"shrink-0 object-contain " + className} draggable={false} />;
}
