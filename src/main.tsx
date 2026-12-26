import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/archivo/standard.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import { TitleReview } from "./review/TitleReview";
import { Workspace } from "./Workspace";

// Its own download, so the homepage doesn't carry it.
const StoreXray = lazy(() => import("./shopify/StoreXray").then((m) => ({ default: m.StoreXray })));

const query = new URLSearchParams(location.search);
const workspace =
  ["workspace", "replay", "audit", "verify"].some((k) => query.has(k)) ||
  ["#how-it-checks", "#consulting", "#repairs", "#main"].includes(location.hash) ||
  document.querySelector('meta[name="studio-film"]');
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {query.has("shopify") ? (
      <Suspense>
        <StoreXray />
      </Suspense>
    ) : workspace ? (
      <Workspace />
    ) : (
      <TitleReview />
    )}
  </StrictMode>,
);
