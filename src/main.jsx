import React from "react";
import { createRoot } from "react-dom/client";
import GameApp from "./components/game/GameApp";
import "./index.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode><GameApp /></React.StrictMode>
);