export default function Sparkline({ data, label, height = 40 }: { data: (number | null)[]; label: string; height?: number }) {
  const v = data.filter((x): x is number => x != null);
  if (v.length < 2) return null;
  const min = Math.min(...v), max = Math.max(...v);
  const w = 120;
  const pts = v.map((y, i) => `${(i / (v.length - 1)) * w},${height - ((y - min) / (max - min || 1)) * (height - 4) - 2}`);
  const up = v[v.length - 1] >= v[0];
  const color = up ? "var(--up)" : "var(--down)";
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${w} ${height}`} className="w-full" style={{ height }} preserveAspectRatio="none">
      <defs>
        <linearGradient id={`g${up}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,${height} ${pts.join(" ")} ${w},${height}`} fill={`url(#g${up})`} />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
