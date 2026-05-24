export type StatusDonutDatum = {
  label: string
  value: number
  color: string
}

type StatusDonutProps = {
  data: StatusDonutDatum[]
  centerValue: string
  centerSubLabel?: string
}

/** Donut SVG pur — remplace Recharts PieChart pour la répartition statuts. */
export function StatusDonut({
  data,
  centerValue,
  centerSubLabel = 'total',
}: StatusDonutProps) {
  const total = data.reduce((s, d) => s + d.value, 0)
  if (!total) return null

  const r = 54
  const cx = 64
  const cy = 64
  const strokeW = 20
  const circumference = 2 * Math.PI * r
  let offset = 0

  const slices = data.map((d) => {
    const pct = d.value / total
    const dash = pct * circumference
    const slice = { ...d, dash, gap: circumference - dash, offset, pct }
    offset += dash
    return slice
  })

  return (
    <svg
      width={128}
      height={128}
      viewBox="0 0 128 128"
      aria-label="Répartition statuts commandes"
      className="mx-auto block"
    >
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        className="stroke-[#E5E7EB] dark:stroke-border"
        strokeWidth={strokeW}
      />
      <g transform={`rotate(-90 ${cx} ${cy})`}>
        {slices.map((s, i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={s.color}
            strokeWidth={strokeW}
            strokeDasharray={`${s.dash} ${s.gap}`}
            strokeDashoffset={-s.offset}
            strokeLinecap="butt"
          />
        ))}
      </g>
      <text
        x={cx}
        y={cy - 2}
        textAnchor="middle"
        dominantBaseline="middle"
        className="fill-[#1F2937] text-[13px] font-semibold dark:fill-foreground"
      >
        {centerValue}
      </text>
      <text
        x={cx}
        y={cy + 14}
        textAnchor="middle"
        className="fill-[#6B7280] text-[9px] dark:fill-muted-foreground"
      >
        {centerSubLabel}
      </text>
    </svg>
  )
}
