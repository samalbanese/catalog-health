const ICON_PATHS = {
  play: "M7 4l13 8-13 8z",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  up: "M4 15v5h16v-5M12 16V4M6 10l6-6 6 6",
  down: "M4 16v4h16v-4M12 3v12M6 9l6 6 6-6",
  check: "M4 12l5 5L20 6",
  back: "M20 12H4m6-6-6 6 6 6",
  undo: "M3 10h12a6 6 0 0 1 0 12M9 4l-6 6 6 6",
  x: "M6 6l12 12M18 6 6 18",
  plus: "M5 12h14M12 5v14",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3",
  list: "M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1",
  pause: "M8 5v14M16 5v14",
  search: "M17 17l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  clock: "M12 6v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  swap: "M3 8h17l-4-4M21 16H4l4 4",
} as const;

export type ReviewIconName = keyof typeof ICON_PATHS;

export function ReviewIcon({ name }: { name: ReviewIconName }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={name === "play" ? "currentColor" : "none"}
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
