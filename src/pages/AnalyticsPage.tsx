import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api, extractApiError } from '../lib/api.ts';
import type { Application } from '../types/index.ts';
import { EmptyState, ExportButton, inputClass, PageHeader, SkeletonRows } from '../components/ui/Primitives.tsx';
import { ScrollReveal } from '../components/ui/AppleMotion.tsx';

interface AnalyticsData {
  range: string;
  series: Array<{
    label: string;
    requests: number;
    errors: number;
    errorRate: number;
    availability: number;
    p50: number;
    p95: number;
    p99: number;
  }>;
  methodDistribution: Array<{ method: string; count: number }>;
  appComparison: Array<{
    name: string;
    requests: number;
    errors: number;
    errorRate: number;
    availability: number;
    p50: number;
    p95: number;
    p99: number;
  }>;
}

const tooltipStyle = {
  backgroundColor: 'rgba(255, 255, 255, 0.94)',
  border: '1px solid rgba(29, 29, 31, 0.08)',
  borderRadius: '14px',
  fontSize: '12px',
  color: '#1D1D1F',
  boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)',
  backdropFilter: 'blur(24px)',
};

export function AnalyticsPage() {
  const { timeRange, liveRevision } = useApp();
  const [apps, setApps] = useState<Application[]>([]);
  const [applicationId, setApplicationId] = useState('');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ applications: Application[] }>('/apps').then((r) => setApps(r.data.applications)).catch(() => {});
  }, [liveRevision]);

  const loadAnalytics = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ range: timeRange });
      if (applicationId) params.set('applicationId', applicationId);
      const res = await api.get<AnalyticsData>(`/monitor/analytics?${params.toString()}`);
      setData(res.data);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load analytics.'));
    } finally {
      setLoading(false);
    }
  }, [timeRange, applicationId]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics, liveRevision]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Analytics"
        description="Historical volume trends, response time percentiles (p50, p95, p99), error curves, and application availability comparisons."
        actions={
          <>
            <ExportButton type="events" range={timeRange} format="csv" label="Export CSV" />
            <select
              value={applicationId}
              onChange={(e) => setApplicationId(e.target.value)}
              className={`${inputClass} w-52 py-2 text-xs`}
            >
              <option value="">All applications</option>
              {apps.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.name}
                </option>
              ))}
            </select>
          </>
        }
      />

      {error && (
        <div className="rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-xs text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <SkeletonRows count={6} />
      ) : !data || data.series.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No historical analytics yet"
          description="Once applications ingest telemetry over time, percentile curves, error trends, and availability comparisons render here."
        />
      ) : (
        <ScrollReveal>
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Latency percentiles */}
            <section className="glass-panel rounded-xl p-5">
              <h2 className="font-display text-sm font-semibold text-white">Response Time Percentiles</h2>
              <p className="mt-0.5 text-xs text-[#65697A]">p50, p95, and p99 latency (ms)</p>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.series}>
                    <CartesianGrid stroke="rgba(29,29,31,0.07)" vertical={false} />
                    <XAxis dataKey="label" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} width={44} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Line type="monotone" dataKey="p50" name="p50 ms" stroke="#0EA76E" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="p95" name="p95 ms" stroke="#D97706" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="p99" name="p99 ms" stroke="#E64980" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Error rate trend */}
            <section className="glass-panel rounded-2xl p-5">
              <h2 className="font-display text-sm font-semibold text-white">Error Rate Trend</h2>
              <p className="mt-0.5 text-xs text-[#65697A]">Percentage of failed requests per time bucket</p>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.series}>
                    <defs>
                      <linearGradient id="obsErr" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#E64980" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#E64980" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(29,29,31,0.07)" vertical={false} />
                    <XAxis dataKey="label" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} width={40} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Area type="monotone" dataKey="errorRate" name="Error %" stroke="#E64980" strokeWidth={2.5} fill="url(#obsErr)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Traffic distribution by method */}
            <section className="glass-panel rounded-2xl p-5">
              <h2 className="font-display text-sm font-semibold text-white">Traffic Distribution by Method</h2>
              <p className="mt-0.5 text-xs text-[#65697A]">Volume split across HTTP verbs</p>
              <div className="mt-4 h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.methodDistribution}>
                    <CartesianGrid stroke="rgba(29,29,31,0.07)" vertical={false} />
                    <XAxis dataKey="method" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} width={36} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="count" name="Requests" fill="#7C5CFA" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Request volume */}
            <section className="glass-panel rounded-2xl p-5">
              <h2 className="font-display text-sm font-semibold text-white">Historical Request Volume</h2>
              <p className="mt-0.5 text-xs text-[#65697A]">Total throughput over the selected window</p>
              <div className="mt-4 h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.series}>
                    <defs>
                      <linearGradient id="obsVol" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0071E3" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#7C5CFA" stopOpacity={0.03} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(29,29,31,0.07)" vertical={false} />
                    <XAxis dataKey="label" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} width={36} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Area type="monotone" dataKey="requests" name="Requests" stroke="#0071E3" strokeWidth={2.5} fill="url(#obsVol)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Comparison table */}
          <section className="glass-panel overflow-hidden rounded-xl">
            <div className="border-b border-white/8 px-5 py-3.5">
              <h2 className="font-display text-sm font-semibold text-white">Application Comparison</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/8 text-[#65697A]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Application</th>
                    <th className="px-4 py-3 text-right font-medium">Requests</th>
                    <th className="px-4 py-3 text-right font-medium">Availability</th>
                    <th className="px-4 py-3 text-right font-medium">Error rate</th>
                    <th className="px-4 py-3 text-right font-medium">p50</th>
                    <th className="px-4 py-3 text-right font-medium">p95</th>
                    <th className="px-5 py-3 text-right font-medium">p99</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {data.appComparison.map((row) => (
                    <tr key={row.name} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-3 font-medium text-white">{row.name}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#D6D8E2]">
                        {row.requests.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-400">
                        {row.availability}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#9295A5]">
                        {row.errorRate}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#9295A5]">
                        {row.p50} ms
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#9295A5]">
                        {row.p95} ms
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-[#9295A5]">
                        {row.p99} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          </div>
        </ScrollReveal>
      )}
    </div>
  );
}
