/**
 * A bar chart drawn on the server, without script (lot 22). The drawing is
 * hidden from assistive technologies: the same values follow in a table,
 * which is the readable alternative of the chart.
 */

export type BarSeries = { label: string; tone: "blue" | "orange" };
export type BarPoint = { label: string; values: number[]; texts: string[] };

const TONES = { blue: "fill-brand-blue", orange: "fill-brand-orange" } as const;
const SWATCHES = { blue: "bg-brand-blue", orange: "bg-brand-orange" } as const;

const WIDTH = 720;
const HEIGHT = 220;
const AXIS = 24;

export function BarChart({ caption, series, points, tableLabel, columnLabel }: { caption: string; series: BarSeries[]; points: BarPoint[]; tableLabel: string; columnLabel: string }) {
  const max = Math.max(1, ...points.flatMap((point) => point.values.map((value) => Math.max(value, 0))));
  const slot = WIDTH / Math.max(points.length, 1);
  const barWidth = Math.max(2, (slot * 0.8) / Math.max(series.length, 1));
  // One label every few bars, so they never overlap.
  const labelEvery = Math.max(1, Math.ceil(points.length / 12));

  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="text-sm font-semibold">{caption}</figcaption>
      <ul className="flex flex-wrap gap-4 text-xs text-ink-soft">
        {series.map((item) => (
          <li key={item.label} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`inline-block size-3 rounded-sm ${SWATCHES[item.tone]}`} />
            {item.label}
          </li>
        ))}
      </ul>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT + AXIS}`} className="h-auto w-full" aria-hidden="true" focusable="false">
        <line x1="0" y1={HEIGHT} x2={WIDTH} y2={HEIGHT} className="stroke-line" strokeWidth="1" />
        {points.map((point, index) => {
          const x = index * slot + slot * 0.1;
          return (
            <g key={`${point.label}-${index}`}>
              {point.values.map((value, position) => {
                const height = (Math.max(value, 0) / max) * (HEIGHT - 8);
                const tone = series[position]?.tone ?? "blue";
                return <rect key={position} x={x + position * barWidth} y={HEIGHT - height} width={barWidth - 1} height={height} className={TONES[tone]} rx="1" />;
              })}
              {index % labelEvery === 0 && (
                <text x={x + (barWidth * series.length) / 2} y={HEIGHT + 16} textAnchor="middle" className="fill-ink-soft text-[11px]">
                  {point.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-brand-blue-ink">{tableLabel}</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[20rem] border-collapse text-left">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-4">
                  {columnLabel}
                </th>
                {series.map((item) => (
                  <th key={item.label} scope="col" className="py-2 pr-4 text-right">
                    {item.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.map((point, index) => (
                <tr key={`${point.label}-${index}`} className="border-b border-line">
                  <th scope="row" className="py-1.5 pr-4 font-normal">
                    {point.label}
                  </th>
                  {point.texts.map((text, position) => (
                    <td key={position} className="py-1.5 pr-4 text-right tabular-nums">
                      {text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
