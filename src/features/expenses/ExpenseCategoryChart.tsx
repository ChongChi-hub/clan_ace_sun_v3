import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import { formatVnd } from '../../lib/format';
import type { Expense, ExpenseCategory } from '../../types/database';
import { CATEGORY_STYLE_MAP, EXPENSE_CATEGORIES } from './expense-constants';

export interface ExpenseCategorySummary {
  category: ExpenseCategory;
  totalAmount: number;
  count: number;
  percentage: number;
  color: string;
}

export interface ExpenseCategoryChartProps {
  expenses: Expense[];
  year: number;
}

function formatCompactAxisVnd(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}k`;
  }
  return String(value);
}

interface ChartTooltipPayloadItem {
  payload?: ExpenseCategorySummary;
}

function CategoryChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ChartTooltipPayloadItem[];
}) {
  const item = active && payload && payload.length > 0 ? payload[0]?.payload : undefined;
  if (!item) {
    return null;
  }

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs shadow-[var(--shadow-lg)]">
      <p className="font-semibold text-[var(--text-primary)]">{item.category}</p>
      <p className="mt-1 font-mono-data font-semibold text-[var(--brand-amber)]">
        {formatVnd(item.totalAmount)}
      </p>
      <p className="mt-0.5 text-[var(--text-muted)]">
        {item.count} khoản chi ({item.percentage.toFixed(1)}%)
      </p>
    </div>
  );
}

/**
 * Summarizes and sorts year expenses descending by category spend,
 * pairing a Recharts BarChart with an accessible breakdown table (never relying on color alone).
 */
export function ExpenseCategoryChart({ expenses, year }: ExpenseCategoryChartProps) {
  const totals = new Map<ExpenseCategory, { totalAmount: number; count: number }>();
  for (const cat of EXPENSE_CATEGORIES) {
    totals.set(cat, { totalAmount: 0, count: 0 });
  }

  let grandTotal = 0;
  for (const item of expenses) {
    const bucket = totals.get(item.category);
    if (bucket) {
      bucket.totalAmount += item.amount;
      bucket.count += 1;
    }
    grandTotal += item.amount;
  }

  const summaries: ExpenseCategorySummary[] = EXPENSE_CATEGORIES.map((category) => {
    const bucket = totals.get(category) ?? { totalAmount: 0, count: 0 };
    const percentage = grandTotal > 0 ? (bucket.totalAmount / grandTotal) * 100 : 0;
    return {
      category,
      totalAmount: bucket.totalAmount,
      count: bucket.count,
      percentage,
      color: CATEGORY_STYLE_MAP[category].color,
    };
  }).sort((a, b) => b.totalAmount - a.totalAmount || b.count - a.count);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <BarChart3 className="h-4 w-4 text-[var(--brand-amber)]" aria-hidden="true" />
            <span>Chi tiêu theo hạng mục ({year})</span>
          </CardTitle>
          <CardDescription>
            Sắp xếp giảm dần theo tổng tiền chi kèm bảng đối chiếu tỷ trọng.
          </CardDescription>
        </div>
        <span className="font-mono-data text-sm font-semibold text-[var(--text-primary)]">
          Tổng: {formatVnd(grandTotal)}
        </span>
      </CardHeader>

      <CardContent>
        {expenses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 px-4 py-8 text-center text-sm text-[var(--text-muted)]">
            Chưa có khoản chi nào trong năm {year} để thống kê biểu đồ.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
            <div
              className="lg:col-span-6 h-[240px] w-full min-w-0"
              role="img"
              aria-label={`Biểu đồ chi tiêu theo hạng mục năm ${year}`}
            >
              <ResponsiveContainer width="100%" height={240} minWidth={0}>
                <BarChart
                  data={summaries}
                  layout="vertical"
                  margin={{ top: 8, right: 20, left: 8, bottom: 8 }}
                >
                  <CartesianGrid
                    stroke="var(--border-subtle)"
                    strokeDasharray="3 3"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    tickFormatter={formatCompactAxisVnd}
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    axisLine={{ stroke: 'var(--border-subtle)' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="category"
                    width={142}
                    tick={{ fill: 'var(--text-primary)', fontSize: 12 }}
                    axisLine={{ stroke: 'var(--border-subtle)' }}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--table-row-hover)' }}
                    content={<CategoryChartTooltip />}
                  />
                  <Bar dataKey="totalAmount" name="Tổng chi" radius={[0, 6, 6, 0]} barSize={24}>
                    {summaries.map((entry) => (
                      <Cell key={entry.category} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="lg:col-span-6 overflow-x-auto">
              <table
                aria-label={`Phân bổ chi tiêu theo hạng mục năm ${year}`}
                className="w-full border-collapse text-left text-sm"
              >
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs uppercase tracking-wide text-[var(--text-muted)]">
                    <th scope="col" className="py-2 pr-3 font-semibold">
                      Hạng mục
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">
                      Số khoản
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">
                      Tỷ lệ
                    </th>
                    <th scope="col" className="py-2 pl-3 text-right font-semibold">
                      Tổng chi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summaries.map((row) => {
                    const style = CATEGORY_STYLE_MAP[row.category];
                    return (
                      <tr
                        key={row.category}
                        className="border-b border-[var(--border-subtle)]/70 last:border-b-0"
                      >
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs"
                              style={{ backgroundColor: row.color }}
                            />
                            <Badge variant={style.badgeVariant}>{row.category}</Badge>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.min(100, Math.max(0, row.percentage))}%`,
                                backgroundColor: row.color,
                              }}
                            />
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-data text-xs text-[var(--text-muted)]">
                          {row.count}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-data text-xs text-[var(--text-primary)]">
                          {row.percentage.toFixed(1)}%
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono-data font-semibold text-[var(--text-primary)]">
                          {formatVnd(row.totalAmount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 font-semibold">
                    <td className="px-2 py-2 text-xs uppercase tracking-wide text-[var(--text-muted)]">
                      Tổng cộng
                    </td>
                    <td className="px-3 py-2 text-right font-mono-data text-xs text-[var(--text-primary)]">
                      {expenses.length}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-data text-xs text-[var(--text-primary)]">
                      100.0%
                    </td>
                    <td className="py-2 pl-3 pr-2 text-right font-mono-data text-sm text-[var(--brand-amber)]">
                      {formatVnd(grandTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
