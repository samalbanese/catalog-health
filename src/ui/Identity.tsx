const paths: Record<string, string> = {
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
      <path d={paths[id]} />
    </svg>
  );
}
export function Lattice() {
  return (
    <svg aria-hidden="true" className="lattice" viewBox="0 0 620 440" fill="none">
      <defs>
        <linearGradient id="face" x2="1" y2="1">
          <stop stopColor="#a6dcff" />
          <stop offset=".5" stopColor="#7699ff" />
          <stop offset="1" stopColor="#435ef5" />
        </linearGradient>
        <linearGradient id="edge" x2="0" y2="1">
          <stop stopColor="#7494ff" />
          <stop offset="1" stopColor="#2529ba" />
        </linearGradient>
      </defs>
      <g stroke="#455689" opacity=".55">
        {Array.from({ length: 23 }, (_, i) => (
          <g key={i}>
            <path d={`M${i * 34 - 460} 0l900 450M${i * 34 - 60} 440l900 -450`} />
          </g>
        ))}
      </g>
      {Array.from({ length: 13 }, (_, i) => (
        <path
          key={i}
          className="flow"
          style={{ animationDelay: -i * 0.3 + "s" }}
          stroke="#98aaff"
          strokeWidth="1.5"
          strokeDasharray="4 85"
          d={`M${-240 + i * 66} 430l900 -450`}
        />
      ))}
      <g transform="translate(318,90)">
        {Array.from({ length: 64 }, (_, i) => {
          const u = i % 8,
            v = i >> 3,
            x = (u - v) * 34,
            y = (u + v) * 17;
          const alert = [11, 26, 38, 53].includes(i),
            span = alert ? 74 : 14 + (Math.sin(u * 0.9 + v * 0.7) + 1) * 14;
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              <path d="M-32 48l32 16 32 -16 -32 -16Z" stroke="#687ee8" fill="#182968" />
              <g className={alert ? "hoverCell" : ""} style={{ animationDelay: -i * 0.7 + "s" }}>
                <path fill={alert ? "#bb411e" : "#2435ac"} d={`M-32 ${32 - span}l32 16v${span}l-32 -16Z`} />
                <path fill={alert ? "#ff7542" : "url(#edge)"} d={`M32 ${32 - span}l-32 16v${span}l32 -16Z`} />
                <path
                  transform={`translate(0 ${32 - span})`}
                  d="M-32 0l32 16 32 -16 -32 -16Z"
                  fill={alert ? "#ffc489" : "url(#face)"}
                  stroke={alert ? "#ffe8c5" : "#a1bdff"}
                />
                {alert && <path stroke="#96300d" strokeWidth="4" d={`M-8 ${28 - span}l10 5m4 2 3 1.5`} />}
              </g>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
