import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertTriangle, Boxes, Plus, RefreshCw, Send } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api, appNameOf, extractApiError, formatRelativeTime } from '../lib/api.ts';
import type { DashboardMetrics } from '../types/index.ts';
import {
  EmptyState,
  ExportButton,
  HealthText,
  MetricTile,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  SeverityText,
  SkeletonRows,
  StatusCodeText,
} from '../components/ui/Primitives.tsx';
import {
  IndeterminateBar,
  PulseConfirmButton,
  ScrollReveal,
} from '../components/ui/AppleMotion.tsx';
import { TestTelemetryModal } from '../components/telemetry/TestTelemetryModal.tsx';

const PIE_COLORS = ['#0EA76E', '#0071E3', '#D97706', '#E64980'];

const tooltipStyle = {
  backgroundColor: 'rgba(255, 255, 255, 0.94)',
  border: '1px solid rgba(29, 29, 31, 0.08)',
  borderRadius: '14px',
  fontSize: '12px',
  color: '#1D1D1F',
  boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)',
  backdropFilter: 'blur(24px)',
};

export function OverviewPage() {
  const { timeRange, liveRevision, health } = useApp();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshState, setRefreshState] = useState<'idle' | 'loading' | 'confirmed'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [testOpen, setTestOpen] = useState(false);

  const loadMetrics = useCallback(async (fromButton = false) => {
    setError(null);
    if (fromButton) setRefreshState('loading');
    try {
      const res = await api.get<DashboardMetrics>(`/monitor/metrics?range=${timeRange}`);
      setData(res.data);
      if (fromButton) {
        setRefreshState('confirmed');
        window.setTimeout(() => setRefreshState('idle'), 1400);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load dashboard metrics.'));
      if (fromButton) setRefreshState('idle');
    } finally {
      setLoading(false);
    }
  }, [timeRange]);

  useEffect(() => {
    loadMetrics(false);
  }, [loadMetrics, liveRevision]);

  const kpis = data?.kpis;
  const hasTelemetry = (kpis?.totalRequests || 0) > 0;
  const hasApps = (kpis?.totalApplications || 0) > 0;

  return (
    <div className="space-y-6">
      <IndeterminateBar active={loading} />
      <PageHeader
        title="Overview"
        description={`Real-time observability metrics computed from MongoDB records over the last ${timeRange}.`}
        actions={
          <>
            <PulseConfirmButton
              variant="secondary"
              state={refreshState}
              idleLabel="Refresh"
              loadingLabel="Syncing..."
              confirmedLabel="Synced"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => loadMetrics(true)}
            />
            <ExportButton type="events" range={timeRange} format="csv" label="Export CSV" />
            <button type="button" onClick={() => setTestOpen(true)} className={secondaryBtnClass}>
              <Send className="h-3.5 w-3.5" />
              Send Test Telemetry
            </button>
            <button
              type="button"
              onClick={() => navigate('/applications')}
              className={primaryBtnClass}
            >
              <Plus className="h-3.5 w-3.5" />
              Register Application
            </button>
          </>
        }
      />

      {error && (
        <div className="glass-panel flex items-start gap-2.5 rounded-2xl border border-rose-400/30 bg-rose-500/12 p-4 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <div>
            <p className="font-medium">{error}</p>
            {health && !health.database.ready && (
              <p className="mt-1 text-rose-200/80">
                Add your `MONGODB_URI` secret in Settings → Secrets, then restart the server.
              </p>
            )}
          </div>
        </div>
      )}

      {/* 8 KPI metric cards with subtle colorful Liquid Glass tints */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile
          label="Total Applications"
          value={loading ? '—' : kpis?.totalApplications ?? 0}
          meta="Registered in this workspace"
          tint="violet"
        />
        <MetricTile
          label="Active Applications"
          value={loading ? '—' : kpis?.activeApplications ?? 0}
          meta="Monitoring ingestion enabled"
          tone="accent"
          tint="cyan"
        />
        <MetricTile
          label="Total API Requests"
          value={loading ? '—' : (kpis?.totalRequests ?? 0).toLocaleString()}
          meta={`Window: ${timeRange}`}
          tint="violet"
        />
        <MetricTile
          label="Average Response Time"
          value={loading ? '—' : hasTelemetry ? `${kpis?.avgResponseTime ?? 0} ms` : '—'}
          meta="Mean latency across requests"
          tint="cyan"
        />
        <MetricTile
          label="Error Rate"
          value={loading ? '—' : hasTelemetry ? `${kpis?.errorRate ?? 0}%` : '—'}
          meta="HTTP 4xx, 5xx & exceptions"
          tone={(kpis?.errorRate || 0) >= 5 ? 'critical' : hasTelemetry ? 'healthy' : 'default'}
          tint={(kpis?.errorRate || 0) >= 5 ? 'rose' : 'emerald'}
        />
        <MetricTile
          label="Uptime Percentage"
          value={
            loading
              ? '—'
              : kpis?.uptimePercentage !== null && kpis?.uptimePercentage !== undefined
                ? `${kpis.uptimePercentage}%`
                : '—'
          }
          meta="Successful response ratio"
          tone={
            kpis?.uptimePercentage != null && kpis.uptimePercentage >= 99
              ? 'healthy'
              : kpis?.uptimePercentage != null && kpis.uptimePercentage < 95
                ? 'warning'
                : 'default'
          }
          tint="emerald"
        />
        <MetricTile
          label="Active Incidents"
          value={loading ? '—' : kpis?.activeIncidents ?? 0}
          meta="Open or acknowledged"
          tone={(kpis?.activeIncidents || 0) > 0 ? 'warning' : 'default'}
          tint={(kpis?.activeIncidents || 0) > 0 ? 'amber' : undefined}
        />
        <MetricTile
          label="Requests Per Minute"
          value={loading ? '—' : hasTelemetry ? kpis?.requestsPerMinute ?? 0 : '—'}
          meta="Averaged over selected range"
          tint="rose"
        />
      </div>

      {/* Onboarding zero-state when no applications or telemetry exist */}
      {!loading && !hasApps && !error && (
        <EmptyState
          icon={Boxes}
          title="Connect your first application to OBSERVA"
          description="Register an application to generate a hashed ingestion API key, then connect your Node.js service or fire a real test telemetry batch to see live charts, errors, and incidents populate."
          action={
            <button
              type="button"
              onClick={() => navigate('/applications')}
              className={primaryBtnClass}
            >
              <Plus className="h-3.5 w-3.5" />
              Register First Application
            </button>
          }
        />
      )}

      {!loading && hasApps && !hasTelemetry && (
        <EmptyState
          icon={Activity}
          title="Waiting for telemetry events"
          description="Your applications are registered and ready. Send an authenticated POST /api/monitor/events request from your backend or use the 1-click test telemetry sender to verify the live pipeline."
          action={
            <>
              <button type="button" onClick={() => setTestOpen(true)} className={primaryBtnClass}>
                <Send className="h-3.5 w-3.5" />
                Send Test Telemetry
              </button>
              <button
                type="button"
                onClick={() => navigate('/developer')}
                className={secondaryBtnClass}
              >
                View SDK Instructions
              </button>
            </>
          }
        />
      )}

      {/* 6 Visualizations when telemetry is present */}
      {hasTelemetry && data && (
        <ScrollReveal delay={0.04}>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* 1. Request traffic over time */}
          <section className="glass-panel rounded-xl p-5">
            <h2 className="font-display text-sm font-semibold text-white">Request Traffic Over Time</h2>
            <p className="mt-0.5 text-xs text-[#65697A]">Total ingested requests across time buckets</p>
            <div className="mt-4 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.trafficSeries}>
                  <defs>
                    <linearGradient id="obsTraffic" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0071E3" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#7C5CFA" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(29,29,31,0.07)" vertical={false} />
                  <XAxis dataKey="label" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} width={36} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="total" name="Requests" stroke="#0071E3" strokeWidth={2.5} fill="url(#obsTraffic)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* 2. Successful vs Failed requests */}
          <section className="glass-panel rounded-2xl p-5">
            <h2 className="font-display text-sm font-semibold text-white">Successful vs Failed Requests</h2>
            <p className="mt-0.5 text-xs text-[#65697A]">Comparison of nominal responses and error responses</p>
            <div className="mt-4 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.trafficSeries}>
                  <CartesianGrid stroke="rgba(29,29,31,0.07)" vertical={false} />
                  <XAxis dataKey="label" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} width={36} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="success" name="Success" stackId="a" fill="#0EA76E" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="errors" name="Errors" stackId="a" fill="#E64980" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* 3. Response time trends */}
          <section className="glass-panel rounded-2xl p-5">
            <h2 className="font-display text-sm font-semibold text-white">Response Time Trend</h2>
            <p className="mt-0.5 text-xs text-[#65697A]">Average latency in milliseconds</p>
            <div className="mt-4 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.trafficSeries}>
                  <CartesianGrid stroke="rgba(29,29,31,0.07)" vertical={false} />
                  <XAxis dataKey="label" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} width={44} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line type="monotone" dataKey="avgLatency" name="Avg ms" stroke="#7C5CFA" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* 4. Error / status distribution */}
          <section className="glass-panel rounded-2xl p-5">
            <h2 className="font-display text-sm font-semibold text-white">Status Distribution</h2>
            <p className="mt-0.5 text-xs text-[#65697A]">HTTP status classes recorded in this period</p>
            <div className="mt-4 flex h-60 flex-col items-center justify-center gap-4 sm:flex-row">
              <div className="h-48 w-48 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.statusDistribution}
                      dataKey="count"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={76}
                      stroke="rgba(255,255,255,0.95)"
                      strokeWidth={3}
                    >
                      {data.statusDistribution.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 text-xs">
                {data.statusDistribution.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between gap-6">
                    <span className="flex items-center gap-2 text-[#D6D8E2]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums text-[#9295A5]">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 5. Application performance comparison */}
          <section className="glass-panel rounded-2xl p-5">
            <h2 className="font-display text-sm font-semibold text-white">Application Performance Comparison</h2>
            <p className="mt-0.5 text-xs text-[#65697A]">Average latency (ms) by application</p>
            <div className="mt-4 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.applicationComparison} layout="vertical">
                  <CartesianGrid stroke="rgba(29,29,31,0.07)" horizontal={false} />
                  <XAxis type="number" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="name" stroke="#6E6E73" fontSize={11} width={110} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="avgLatency" name="Avg ms" fill="#7C5CFA" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* 6. Availability history */}
          <section className="glass-panel rounded-2xl p-5">
            <h2 className="font-display text-sm font-semibold text-white">Availability History</h2>
            <p className="mt-0.5 text-xs text-[#65697A]">Percentage of non-error responses per bucket</p>
            <div className="mt-4 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.trafficSeries}>
                  <defs>
                    <linearGradient id="obsAvail" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0EA76E" stopOpacity={0.26} />
                      <stop offset="95%" stopColor="#0EA76E" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(29,29,31,0.07)" vertical={false} />
                  <XAxis dataKey="label" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 100]} stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} width={38} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="availability" name="Uptime %" stroke="#0EA76E" strokeWidth={2.5} fill="url(#obsAvail)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>
          </div>
        </ScrollReveal>
      )}

      {/* Operational summary tables */}
      {data && hasApps && (
        <ScrollReveal delay={0.06}>
          <div className="-mb-[51px] -ml-[30px] -mr-[33px] -mt-[23px] grid grid-cols-1 gap-5 overflow-hidden rounded-[32px] border-2 border-solid border-[#1D1D1F]/18 bg-white/45 p-5 shadow-[0_12px_36px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-white/80 backdrop-blur-xl xl:grid-cols-2">
          {/* Application health */}
          <section className="glass-panel rounded-xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-white">Application Health</h2>
              <button
                type="button"
                onClick={() => navigate('/applications')}
                className="text-xs text-[#B4A9FF] hover:text-white"
              >
                View all
              </button>
            </div>
            <div className="mt-4 overflow-x-auto">
              {loading ? (
                <SkeletonRows count={3} />
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/8 text-[#65697A]">
                    <tr>
                      <th className="py-2.5 pr-4 font-medium">Application</th>
                      <th className="py-2.5 pr-4 font-medium">Health</th>
                      <th className="py-2.5 text-right font-medium">Last activity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {data.applications.slice(0, 6).map((app) => (
                      <tr
                        key={app._id}
                        onClick={() => navigate(`/applications/${app._id}`)}
                        className="cursor-pointer transition-colors hover:bg-white/[0.03]"
                      >
                        <td className="py-2.5 pr-4">
                          <span className="font-medium text-white">{app.name}</span>
                          <span className="ml-2 text-[#65697A]">· {app.environment}</span>
                        </td>
                        <td className="py-2.5 pr-4">
                          <HealthText status={app.healthStatus} />
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-[#9295A5]">
                          {formatRelativeTime(app.lastActivityAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {/* Recent incidents */}
          <section className="glass-panel rounded-xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-white">Recent Incidents</h2>
              <button
                type="button"
                onClick={() => navigate('/incidents')}
                className="text-xs text-[#B4A9FF] hover:text-white"
              >
                Manage
              </button>
            </div>
            <div className="mt-4">
              {data.recentIncidents.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#65697A]">
                  No incidents recorded. Configure threshold rules in Alerts &amp; Incidents.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.05]">
                  {data.recentIncidents.slice(0, 5).map((inc) => (
                    <div key={inc._id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-white">{inc.title}</p>
                        <p className="mt-0.5 text-[#65697A]">
                          {appNameOf(inc.applicationId)} · {inc.status} · {formatRelativeTime(inc.startedAt)}
                        </p>
                      </div>
                      <SeverityText severity={inc.severity} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Recent monitoring events */}
          <section className="glass-panel rounded-xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-white">Recent Telemetry Events</h2>
              <button
                type="button"
                onClick={() => navigate('/performance')}
                className="text-xs text-[#B4A9FF] hover:text-white"
              >
                Inspect APIs
              </button>
            </div>
            <div className="mt-4 overflow-x-auto">
              {data.recentEvents.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#65697A]">
                  No recent events in this time range.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/8 text-[#65697A]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Endpoint</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {data.recentEvents.slice(0, 6).map((ev) => (
                      <tr key={ev._id} className="hover:bg-white/[0.02]">
                        <td className="py-2 pr-3 font-mono text-[#D6D8E2]">
                          <span className="text-[#8B7CFF]">{ev.method}</span> {ev.endpoint}
                        </td>
                        <td className="py-2 pr-3">
                          <StatusCodeText code={ev.statusCode} />
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums text-[#9295A5]">
                          {ev.responseTime} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {/* System activity */}
          <section className="glass-panel rounded-xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-white">System Activity</h2>
              <button
                type="button"
                onClick={() => navigate('/activity')}
                className="text-xs text-[#B4A9FF] hover:text-white"
              >
                Full log
              </button>
            </div>
            <div className="mt-4 divide-y divide-white/[0.05]">
              {data.activityLogs.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#65697A]">
                  Workspace audit events will appear here.
                </p>
              ) : (
                data.activityLogs.slice(0, 6).map((log) => (
                  <div key={log._id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">{log.userName}</span>
                      <span className="font-mono text-[11px] tabular-nums text-[#65697A]">
                        {formatRelativeTime(log.timestamp)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[#9295A5]">{log.description}</p>
                  </div>
                ))
              )}
            </div>
          </section>
          </div>
        </ScrollReveal>
      )}

      <TestTelemetryModal
        open={testOpen}
        onClose={() => setTestOpen(false)}
        onSent={() => loadMetrics(false)}
      />
    </div>
  );
}
