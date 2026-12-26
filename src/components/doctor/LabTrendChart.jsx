import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { buildLabTrendSeries } from '../../lib/labTrends.js'

const SERIES_COLORS = ['#1525A8', '#B91C1C', '#0F766E', '#B45309', '#6D28D9']

export { buildLabTrendSeries }

export function LabTrendChart({ labs = [] }) {
  const series = buildLabTrendSeries(labs)
  if (series.length === 0) return null

  return (
    <div className="space-y-4">
      {series.map((item, idx) => (
        <section
          key={item.key}
          className="print-card min-w-0 max-w-full overflow-hidden rounded-[22px] border border-[#DCD5B9] bg-[#FFFDF5] p-4 sm:p-5 shadow-card"
        >
          <h3 className="font-display text-sm font-bold text-[#1525A8] break-anywhere">
            {item.name} Trend Over Time{item.unit ? ` (${item.unit})` : ''}
          </h3>
          <div className="mt-4 h-48 sm:h-52 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={item.points} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E3CC" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: '#535775', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis domain={['auto', 'auto']} tick={{ fill: '#535775', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #DCD5B9',
                    backgroundColor: '#FFFDF5',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#B91C1C', stroke: '#FFFDF5', strokeWidth: 1.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      ))}
    </div>
  )
}
