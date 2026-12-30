const ICON_PATHS: Record<string, string> = {
  review: "M4 5H20V19H4ZM4 10H20M9 10V19",
  map: "M9 3H15V9H9ZM12 9V13M5 16V13H19V16M2 16H8V21H2ZM16 16H22V21H16Z",
  sheet: "M3 4H21V20H3ZM9 4V20M15 4V20M3 10H21M3 15H21",
  batch: "M3 6L6 9L10 4M13 7H21M3 16L6 19L10 14M13 17H21",
  quality: "M4 19H20M6 16V11M12 16V5M18 16V8",
  photos: "M3 4H21V20H3ZM3 17L9 11L14 16L17 13L21 17M15 8H16V9H15Z",
  versions: "M3 8H20L16 4M21 16H4L8 20",
  verify: "M12 2L21 6V12Q21 18 12 22Q3 18 3 12V6ZM8 12L11 15L16 9",
  enrich: "M12 2L15 9L22 12L15 15L12 22L9 15L2 12L9 9Z",
  channels: "M4 12H11L17 5H21M11 12L17 19H21M17 12H21",
  timeline: "M3 5V10H8M4 9A9 9 0 1 1 4 16M12 7V12L16 15",
  audit: "M5 3H15L20 8V21H5ZM9 16V13M13 16V9M17 16V11",
};

export function Icon({ id }: { id: string }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[id]} />
    </svg>
  );
}

export function Lattice() {
  return (
    <svg aria-hidden="true" className="lattice" viewBox="0 0 620 440" fill="none">
      <defs>
        <linearGradient id="face" x2="1" y2="1">
          <stop stopColor="#9ec2ff" />
          <stop offset=".5" stopColor="#5a82f7" />
          <stop offset="1" stopColor="#214ee7" />
        </linearGradient>
        <linearGradient id="edge" x2="0" y2="1">
          <stop stopColor="#4f74ea" />
          <stop offset="1" stopColor="#1b2c78" />
        </linearGradient>
        <radialGradient id="studio-light">
          <stop stopColor="#214ee7" stopOpacity=".46" />
          <stop offset=".6" stopColor="#1c2735" stopOpacity=".3" />
          <stop offset="1" stopColor="#161b20" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="studio-fade">
          <stop offset=".6" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id="studio-field">
          <ellipse cx="310" cy="220" rx="310" ry="220" fill="url(#studio-fade)" />
        </mask>
        <pattern id="studio-grid" width="68" height="34" patternUnits="userSpaceOnUse" x="4" y="5">
          <path d="M0 0L68 34M0 34L68 0" stroke="#536888" strokeOpacity=".34" />
          <circle cx="34" cy="17" r="1.5" fill="#89a8ff" />
        </pattern>
      </defs>
      <ellipse cx="310" cy="220" rx="310" ry="220" fill="url(#studio-light)" />
      <g mask="url(#studio-field)">
        <path d="M0 0H620V440H0Z" fill="url(#studio-grid)" />
        {Array.from({ length: 8 }, (_, i) => (
          <path
            key={i}
            className="flow"
            style={{ animationDelay: -i * 0.6 + "s" }}
            stroke="#c9ff76"
            strokeOpacity=".8"
            strokeWidth="2"
            strokeDasharray="11 167"
            d={`M-64 ${243 + i * 68}l900 -450`}
          />
        ))}
      </g>
      <g transform="translate(310,243)">
        <path d="M-288 19L0 163 288 19 0 -125Z" fill="#0c1014" />
        <path d="M-288 0L0 144V161L-288 17Z" fill="#232c37" />
        <path d="M288 0L0 144V161L288 17Z" fill="#182029" />
        <path d="M-288 9L0 153 288 9" stroke="#6889ff" strokeWidth="2" />
        <path d="M-288 0L0 144 288 0 0 -144Z" fill="#1f262e" stroke="#8aa8ff" strokeWidth="2" />
        <path d="M-278 0L0 139 278 0 0 -139Z" stroke="#36465c" />
        <path d="M-250 28L-222 42M222 42L250 28" stroke="#c9ff76" strokeWidth="3" />
      </g>
      <g transform="translate(310,76)">
        {Array.from({ length: 64 }, (_, i) => {
          const col = i % 8;
          const row = i >> 3;
          const x = (col - row) * 34;
          const y = (col + row) * 17;
          const alert = [11, 26, 38, 53].includes(i);
          const height = alert ? 74 : 14 + (Math.sin(col * 0.9 + row * 0.7) + 1) * 14;
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              <path d="M-32 48l32 16 32 -16 -32 -16Z" stroke="#3c4b62" fill="#1c232d" />
              <g className={alert ? "hoverCell" : ""} style={{ animationDelay: -i * 0.7 + "s" }}>
                <path
                  fill={alert ? "#b42d18" : "#1c338f"}
                  d={`M-32 ${32 - height}l32 16v${height}l-32 -16Z`}
                />
                <path
                  fill={alert ? "#ff7c52" : "url(#edge)"}
                  d={`M32 ${32 - height}l-32 16v${height}l32 -16Z`}
                />
                <path
                  transform={`translate(0 ${32 - height})`}
                  d="M-32 0l32 16 32 -16 -32 -16Z"
                  fill={alert ? "#ffc994" : "url(#face)"}
                  stroke={alert ? "#ffe8cc" : "#a8c6ff"}
                />
                {alert && <path stroke="#7a1c0d" strokeWidth="4" d={`M-8 ${28 - height}l10 5m4 2 3 1.5`} />}
              </g>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
