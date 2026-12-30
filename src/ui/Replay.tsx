import { useEffect, useState } from "react";
import { downloadText } from "../sample";
import { review, stages, summary } from "../verification";
import { StudioFooter, StudioHeader } from "./Chrome";
import { exampleHistory } from "./Verification";

const OUTCOME_ACTIONS = {
  Conflict: "Compare the mapping rule with the approved color before changing the listing again.",
  Original: "The channel still shows the original color. Check when the channel last imported this feed.",
  Unverified:
    "The SKU is missing from this export. Check the export scope and product identifier before retrying.",
  Matched: "The export matches the approved color. No further action for this check.",
};

const CONTACT_MAIL =
  "mailto:hello@samalbanese.com?subject=Marketplace%20Operations%20Studio%20%E2%80%94%20Feed%20Replay";

export function Replay() {
  const [ledger] = useState(exampleHistory);
  const [selectedSku, setSelectedSku] = useState(ledger.repairs[0].sku);
  const [cycleIndex, setCycleIndex] = useState(1);

  useEffect(() => {
    document.title = "Feed Repair Replay | Marketplace Operations Studio";
  }, []);

  const results = review(ledger, cycleIndex);
  const current = results.find((item) => item.repair.sku === selectedSku)!;
  const { repair, readings, status, owner, first, reopened } = current;

  return (
    <>
      <StudioHeader current="replay" />
      <main id="main" className="replay" tabIndex={-1}>
        <div className="replay-head">
          <div>
            <p className="dateline mono">WESTBROOK &amp; CO. / SYNTHETIC DEMO</p>
            <h1>
              Who changed Navy
              <br />
              to <em>Midnight?</em>
            </h1>
          </div>
          <p>Four sizes. One approved color. Pick a size and switch exports to see which fixes held.</p>
        </div>

        <section className="lab" aria-label="Compare sample exports">
          <div className="controls">
            <div role="group" aria-label="Size">
              {["XS", "S", "M", "L"].map((size) => {
                const skuId = ledger.repairs.find((item) => item.sku.endsWith("-" + size))!.sku;
                return (
                  <button
                    type="button"
                    key={skuId}
                    aria-pressed={selectedSku === skuId}
                    onClick={() => setSelectedSku(skuId)}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
            <div role="group" aria-label="Export">
              {["First export", "Next export"].map((label, index) => (
                <button
                  type="button"
                  key={label}
                  aria-pressed={cycleIndex === index}
                  onClick={() => setCycleIndex(index)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div aria-live="polite" aria-atomic="true">
            <div className="skuLine">
              <span className="mono">{selectedSku}</span>
              <span>
                Original <b>{repair.before}</b> → Approved <b>{repair.after}</b>
              </span>
            </div>
            <div className="routeStrip">
              {stages.map((stage, index) => {
                const value = readings[index];
                const stateClass =
                  stage === first
                    ? "delta"
                    : typeof value !== "string"
                      ? "gap"
                      : value === repair.after
                        ? "ok"
                        : "diff";
                return (
                  <div key={stage} className={stateClass}>
                    <small>{stage}</small>
                    <strong>{typeof value === "string" ? value : (value?.gap ?? "No snapshot")}</strong>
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
                {OUTCOME_ACTIONS[status]}
              </p>
            </div>
          </div>

          <div className="ledger">
            {["Matched", "Original", "Conflict", "Unverified"].map((label) => (
              <span key={label}>
                <b>{results.filter((item) => item.status === label).length}</b> {label}
              </span>
            ))}
            <button
              type="button"
              onClick={() =>
                downloadText("sample-export-" + (cycleIndex + 1) + ".txt", summary(results), "text/plain")
              }
            >
              Download counts ↓
            </button>
          </div>
        </section>

        <p className="limit">
          This compares supplied files. The suggested owner is a starting point. A match confirms only what
          the export contained, not marketplace acceptance.
        </p>

        <section className="nextStep" aria-labelledby="replay-why">
          <div>
            <h2 id="replay-why">Why track repairs across exports?</h2>
            <p>
              Catalog fixes often disappear between supplier sheets, feed templates, and live channel exports.
              Studio tracks approved field values across cycles and isolates the first stage that
              drifted—entirely in your browser.
            </p>
          </div>
          <div className="nextStep-links">
            <a className="btn btn-primary" href={location.pathname + "?audit"}>
              Explore the sample audit →
            </a>
            <a className="btn" href={location.pathname + "?workspace"}>
              Open full workspace
            </a>
            <a className="btn" href={CONTACT_MAIL}>
              Email Sam ↗
            </a>
          </div>
        </section>
      </main>
      <StudioFooter />
    </>
  );
}
