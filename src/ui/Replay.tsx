import { useState } from "react";
import { review, stages, summary } from "../verification";
import { downloadText } from "../sample";
import { exampleHistory } from "./Verification";
import "./replay.css";

const actions = {
  Conflict: "Compare the mapping rule with the approved color before changing the listing again.",
  Original: "The channel still shows the original color. Check when the channel last imported this feed.",
  Unverified:
    "The SKU is missing from this export. Check the export scope and product identifier before retrying.",
  Matched: "The export matches the approved color. No further action for this check.",
};
const mail =
  "mailto:hello@samalbanese.com?subject=Catalog%20audit%20from%20the%20feed%20replay&body=" +
  encodeURIComponent(
    "Hi Sam,\n\nI'd like a first look at our catalog.\nMarketplace: \nApproximate rows: \nIssue that keeps coming back: \n\nCan you confirm scope and timing?",
  );
export function Replay() {
  const [book] = useState(exampleHistory);
  const [sku, pick] = useState(book.repairs[0].sku);
  const [cycle, setCycle] = useState(1);
  const results = review(book, cycle);
  const row = results.find((r) => r.repair.sku === sku)!;
  const { repair, readings, status, owner, first, reopened } = row;
  return (
    <main id="main" className="replay">
      <div className="replayTop">
        <a href={location.pathname}>← Marketplace Operations Studio</a>
        <span className="mono">WESTBROOK &amp; CO. / SYNTHETIC DEMO</span>
      </div>
      <header>
        <h1>
          Who changed Navy
          <br />
          to <em>Midnight?</em>
        </h1>
        <p>Four sizes. One approved color. Pick a size and switch exports to see which fixes held.</p>
      </header>
      <section className="lab" aria-label="Compare sample exports">
        <div className="controls">
          <div role="group" aria-label="Size">
            {["XS", "S", "M", "L"].map((size) => {
              const id = book.repairs.find((r) => r.sku.endsWith("-" + size))!.sku;
              return (
                <button key={id} aria-pressed={sku === id} onClick={() => pick(id)}>
                  {size}
                </button>
              );
            })}
          </div>
          <div role="group" aria-label="Export">
            {["First export", "Next export"].map((text, k) => (
              <button key={k} aria-pressed={cycle === k} onClick={() => setCycle(k)}>
                {text}
              </button>
            ))}
          </div>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <div className="skuLine">
            <span className="mono">{sku}</span>
            <span>
              Original <b>{repair.before}</b> → Approved <b>{repair.after}</b>
            </span>
          </div>
          <div className="routeStrip">
            {stages.map((stage, i) => {
              const v = readings[i];
              return (
                <div
                  key={stage}
                  className={
                    stage === first
                      ? "delta"
                      : typeof v !== "string"
                        ? "gap"
                        : v === repair.after
                          ? "ok"
                          : "diff"
                  }
                >
                  <small>{stage}</small>
                  <strong>{typeof v === "string" ? v : (v?.gap ?? "No snapshot")}</strong>
                </div>
              );
            })}
          </div>
          <div className="finding">
            <div>
              <b>
                {reopened ? "Reopened · " : ""}
                {status}
              </b>{" "}
              <span>{owner}</span>
            </div>
            <p>
              {first && (
                <>
                  First observed difference at <strong>{first}</strong>.{" "}
                </>
              )}
              {actions[status]}
            </p>
          </div>
        </div>
        <div className="ledger">
          {["Matched", "Original", "Conflict", "Unverified"].map((label) => (
            <span key={label}>
              <b>{results.filter((r) => r.status === label).length}</b> {label}
            </span>
          ))}
          <button
            onClick={() =>
              downloadText("sample-export-" + (cycle + 1) + ".txt", summary(results), "text/plain")
            }
          >
            Download counts ↓
          </button>
        </div>
      </section>
      <p className="limit">
        This compares supplied files. The suggested owner is a starting point. A match confirms only what the
        export contained, not marketplace acceptance.
      </p>
      <section className="nextStep">
        <div>
          <h2>Does a fix keep coming back?</h2>
          <p>
            Start with the free checker, or ask Sam for a $500 first look. You get a ranked repair plan and a
            walkthrough. The fee goes toward a build. If there’s nothing worth automating, you don’t pay.
          </p>
          <p>Share the channel, rough row count and recurring issue. Leave files and credentials out.</p>
        </div>
        <div>
          <a href={mail}>Ask Sam about an audit ↗</a>
          <a href={location.pathname + "?audit"}>Explore the sample audit →</a>
        </div>
      </section>
    </main>
  );
}
