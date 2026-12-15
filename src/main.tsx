import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/archivo/standard.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import { TitleReview } from "./review/TitleReview";
import { Workspace } from "./Workspace";

const query = new URLSearchParams(location.search);
const workspace =
  ["workspace", "replay", "audit", "verify"].some((k) => query.has(k)) ||
  ["#how-it-checks", "#consulting", "#repairs", "#main"].includes(location.hash) ||
  document.querySelector('meta[name="studio-film"]');
createRoot(document.getElementById("root")!).render(
  <StrictMode>{workspace ? <Workspace /> : <TitleReview />}</StrictMode>,
);
