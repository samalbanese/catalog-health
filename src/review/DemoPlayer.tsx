import { DEMO_END_MS, DEMO_LABELS } from "./helpers";
import { ReviewIcon } from "./icons";

interface DemoPlayerProps {
  elapsedMs: number;
  shotIndex: number;
  paused: boolean;
  onTogglePause: () => void;
  onExit: () => void;
}

export function DemoPlayer({ elapsedMs, shotIndex, paused, onTogglePause, onExit }: DemoPlayerProps) {
  const finished = elapsedMs === DEMO_END_MS;
  return (
    <div className="player">
      <div className="progress">
        <i style={{ width: `${(elapsedMs / DEMO_END_MS) * 100}%` }} />
      </div>
      <div className="shell">
        <button
          type="button"
          aria-label={finished ? "Replay" : paused ? "Resume" : "Pause"}
          onClick={onTogglePause}
        >
          <ReviewIcon name={finished ? "undo" : paused ? "play" : "pause"} />
        </button>
        <strong>{DEMO_LABELS[Math.min(shotIndex, DEMO_LABELS.length - 1)]}</strong>
        <button type="button" onClick={onExit}>
          {finished ? "Try it" : "Exit"}
          <ReviewIcon name="x" />
        </button>
      </div>
    </div>
  );
}
