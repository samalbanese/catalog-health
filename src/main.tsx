import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/archivo/standard.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import { Replay } from "./ui/Replay";
import { App } from "./App";
import "./styles.css";
import "./studio.css";
import "./explorer.css";
import "./operations.css";
import "./precision.css";
import "./quality.css";
import "./verification.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>{new URLSearchParams(location.search).has("replay") ? <Replay /> : <App />}</StrictMode>,
);
