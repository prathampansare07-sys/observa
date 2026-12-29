import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Gauge } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api, appNameOf, extractApiError, formatDateTime } from '../lib/api.ts';
import type { Application, MonitoringEvent } from '../types/index.ts';
import {
  EmptyState,
  ExportButton,
  inputClass,
  MetricTile,
  Modal,
  PageHeader,
  secondaryBtnClass,
  SkeletonRows,
  StatusCodeText,
} from '../components/ui/Primitives.tsx';
import { ScrollReveal } from '../components/ui/AppleMotion.tsx';

interface EndpointStat {
  endpoint: string;
  method: string;
  count: number;
  errors: number;
  errorRate: number;
  avgLatency: number;
  medianLatency: number;
  p95Latency: number;
  maxLatency: number;
}

interface LogsResponse {
  events: MonitoringEvent[];
  pagination: { page: number; limit: number; total: number; pages: number };
  summary: { totalRequests: number; avgLatency: number; medianLatency: number; p95Latency: number };
  endpoints: EndpointStat[];
  slowestEndpoints: EndpointStat[];
  fastestEndpoints: EndpointStat[];
  statusCodes: Array<{ statusCode: string; count: number }>;
}

export function ApiPerformancePage() {
  const { timeRange, liveRevision, globalSearch } = useApp();
  const [apps, setApps] = useState<Application[]>([]);
  const [applicationId, setApplicationId] = useState('');
  const [environment, setEnvironment] = useState('all');
  const [method, setMethod] = useState('all');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<LogsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<MonitoringEvent | null>(null);

  useEffect(() => {
    api.get<{ applications: Application[] }>('/apps').then((r) => setApps(r.data.applications)).catch(() => {});
  }, [liveRevision]);

  const loadLogs = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({
        range: timeRange,
        page: String(page),
        limit: '20',
      });
      if (applicationId) params.set('applicationId', applicationId);
      if (environment !== 'all') params.set('environment', environment);
      if (method !== 'all') params.set('method', method);
      if (status !== 'all') params.set('status', status);
      if (globalSearch.trim()) params.set('search', globalSearch.trim());

      const res = await api.get<LogsResponse>(`/monitor/logs?${params.toString()}`);
      setData(res.data);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load API performance data.'));
    } finally {
      setLoading(false);
    }
  }, [timeRange, page, applicationId, environment, method, status, globalSearch]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs, liveRevision]);

  const summary = data?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="API Performance"
        description="Endpoint-level latency rankings, HTTP status distributions, and individual request inspection."
        actions={
          <>
            <ExportButton type="events" range={timeRange} format="csv" label="Export CSV" />
            <ExportButton type="events" range={timeRange} format="json" label="JSON" />
          </>
        }
      />

      {/* Filter bar */}
      <div className="glass-panel grid grid-cols-1 gap-3 rounded-xl p-4 sm:grid-cols-2 lg:grid-cols-4">
        <select
          value={applicationId}
          onChange={(e) => {
            setApplicationId(e.target.value);
            setPage(1);
          }}
          className={inputClass}
        >
          <option value="">All applications</option>
          {apps.map((a) => (
            <option key={a._id} value={a._id}>
              {a.name}
            </option>
          ))}
        </select>

        <select
          value={environment}
          onChange={(e) => {
            setEnvironment(e.target.value);
            setPage(1);
          }}
          className={inputClass}
        >
          <option value="all">All environments</option>
          <option value="production">Production</option>
          <option value="staging">Staging</option>
          <option value="development">Development</option>
        </select>

        <select
          value={method}
          onChange={(e) => {
            setMethod(e.target.value);
            setPage(1);
          }}
          className={inputClass}
        >
          <option value="all">All HTTP methods</option>
          <option value="GET">GET</option>
          <option value="POST">POST</option>
          <option value="PUT">PUT</option>
          <option value="PATCH">PATCH</option>
          <option value="DELETE">DELETE</option>
        </select>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className={inputClass}
        >
          <option value="all">All status codes</option>
          <option value="2xx">2xx Success</option>
          <option value="3xx">3xx Redirect</option>
          <option value="4xx">4xx Client Error</option>
          <option value="5xx">5xx Server Error</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Total Requests" value={(summary?.totalRequests || 0).toLocaleString()} />
        <MetricTile
          label="Average Latency"
          value={summary?.totalRequests ? `${summary.avgLatency} ms` : '—'}
        />
        <MetricTile
          label="Median Latency (p50)"
          value={summary?.totalRequests ? `${summary.medianLatency} ms` : '—'}
        />
        <MetricTile
          label="Tail Latency (p95)"
          value={summary?.totalRequests ? `${summary.p95Latency} ms` : '—'}
          tone={(summary?.p95Latency || 0) >= 1000 ? 'warning' : 'default'}
        />
      </div>

      {loading ? (
        <SkeletonRows count={6} />
      ) : !data || data.events.length === 0 ? (
        <EmptyState
          icon={Gauge}
          title="No API requests match these filters"
          description="Send telemetry to OBSERVA or broaden the selected time range and filters."
        />
      ) : (
        <ScrollReveal>
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <section className="glass-panel rounded-xl p-5">
              <h2 className="font-display text-sm font-semibold text-white">Slowest Endpoints</h2>
              <div className="mt-3 divide-y divide-white/[0.05]">
                {data.slowestEndpoints.map((ep) => (
                  <div key={`${ep.method}:${ep.endpoint}`} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                    <span className="truncate font-mono text-[#D6D8E2]">
                      <span className="text-[#8B7CFF]">{ep.method}</span> {ep.endpoint}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums text-amber-400">
                      {ep.avgLatency} ms
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="glass-panel rounded-xl p-5">
              <h2 className="font-display text-sm font-semibold text-white">Fastest Endpoints</h2>
              <div className="mt-3 divide-y divide-white/[0.05]">
                {data.fastestEndpoints.map((ep) => (
                  <div key={`${ep.method}:${ep.endpoint}`} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                    <span className="truncate font-mono text-[#D6D8E2]">
                      <span className="text-[#8B7CFF]">{ep.method}</span> {ep.endpoint}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums text-emerald-400">
                      {ep.avgLatency} ms
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="glass-panel rounded-xl p-5">
              <h2 className="font-display text-sm font-semibold text-white">HTTP Status Codes</h2>
              <div className="mt-3 h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.statusCodes}>
                    <CartesianGrid stroke="rgba(29,29,31,0.07)" vertical={false} />
                    <XAxis dataKey="statusCode" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} width={32} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(255, 255, 255, 0.94)',
                        border: '1px solid rgba(29, 29, 31, 0.08)',
                        borderRadius: '14px',
                        fontSize: '12px',
                        color: '#1D1D1F',
                        boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)',
                      }}
                    />
                    <Bar dataKey="count" fill="#0071E3" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Endpoint breakdown table */}
          <section className="glass-panel overflow-hidden rounded-xl">
            <div className="border-b border-white/8 px-5 py-3.5">
              <h2 className="font-display text-sm font-semibold text-white">Endpoint Performance</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/8 text-[#65697A]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Endpoint</th>
                    <th className="px-4 py-3 text-right font-medium">Requests</th>
                    <th className="px-4 py-3 text-right font-medium">Avg</th>
                    <th className="px-4 py-3 text-right font-medium">Median</th>
                    <th className="px-4 py-3 text-right font-medium">p95</th>
                    <th className="px-5 py-3 text-right font-medium">Error rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {data.endpoints.map((ep) => (
                    <tr key={`${ep.method}:${ep.endpoint}`} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-3 font-mono text-[#D6D8E2]">
                        <span className="text-[#8B7CFF]">{ep.method}</span> {ep.endpoint}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-white">{ep.count}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#9295A5]">{ep.avgLatency} ms</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#9295A5]">{ep.medianLatency} ms</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#9295A5]">{ep.p95Latency} ms</td>
                      <td
                        className={`px-5 py-3 text-right font-mono tabular-nums ${
                          ep.errorRate >= 5 ? 'text-red-400' : 'text-[#9295A5]'
                        }`}
                      >
                        {ep.errorRate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Individual API request log */}
          <section className="glass-panel overflow-hidden rounded-xl">
            <div className="flex items-center justify-between border-b border-white/8 px-5 py-3.5">
              <h2 className="font-display text-sm font-semibold text-white">Request Log</h2>
              <span className="font-mono text-[11px] tabular-nums text-[#65697A]">
                Page {data.pagination.page} / {data.pagination.pages}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/8 text-[#65697A]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Endpoint</th>
                    <th className="px-4 py-3 font-medium">Application</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Latency</th>
                    <th className="px-5 py-3 text-right font-medium">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {data.events.map((ev) => (
                    <tr
                      key={ev._id}
                      onClick={() => setSelectedEvent(ev)}
                      className="cursor-pointer transition-colors hover:bg-white/[0.03]"
                    >
                      <td className="px-5 py-3 font-mono text-[#D6D8E2]">
                        <span className="text-[#8B7CFF]">{ev.method}</span> {ev.endpoint}
                      </td>
                      <td className="px-4 py-3 text-[#9295A5]">
                        {appNameOf(ev.applicationId)} · {ev.environment}
                      </td>
                      <td className="px-4 py-3">
                        <StatusCodeText code={ev.statusCode} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#9295A5]">
                        {ev.responseTime} ms
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-[#65697A]">
                        {formatDateTime(ev.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-white/8 px-5 py-3">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className={secondaryBtnClass}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= data.pagination.pages}
                onClick={() => setPage((p) => p + 1)}
                className={secondaryBtnClass}
              >
                Next
              </button>
            </div>
          </section>
          </div>
        </ScrollReveal>
      )}

      {/* Request inspector modal */}
      <Modal
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title="Inspect API Request"
        maxWidth="max-w-xl"
      >
        {selectedEvent && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/8 bg-[#080A10]/70 p-4">
              <div>
                <p className="text-[#65697A]">Endpoint</p>
                <p className="mt-1 font-mono text-white">
                  {selectedEvent.method} {selectedEvent.endpoint}
                </p>
              </div>
              <div>
                <p className="text-[#65697A]">Status &amp; Latency</p>
                <p className="mt-1 flex items-center gap-2 font-mono">
                  <StatusCodeText code={selectedEvent.statusCode} />
                  <span className="text-[#9295A5]">· {selectedEvent.responseTime} ms</span>
                </p>
              </div>
              <div>
                <p className="text-[#65697A]">Application</p>
                <p className="mt-1 text-white">
                  {appNameOf(selectedEvent.applicationId)} · {selectedEvent.environment}
                </p>
              </div>
              <div>
                <p className="text-[#65697A]">Timestamp</p>
                <p className="mt-1 font-mono text-[#D6D8E2]">{formatDateTime(selectedEvent.timestamp)}</p>
              </div>
            </div>

            {selectedEvent.message && (
              <div>
                <p className="mb-1 text-[#65697A]">Message</p>
                <p className="rounded-lg border border-white/8 bg-[#080A10]/70 p-3 text-[#D6D8E2]">
                  {selectedEvent.message}
                </p>
              </div>
            )}

            {selectedEvent.metadata && (
              <div>
                <p className="mb-1 text-[#65697A]">Redacted Metadata</p>
                <pre className="overflow-x-auto rounded-lg border border-white/8 bg-[#080A10]/70 p-3 font-mono text-[11px] text-[#D6D8E2]">
                  {JSON.stringify(selectedEvent.metadata, null, 2)}
                </pre>
              </div>
            )}

            {selectedEvent.stackTrace && (
              <div>
                <p className="mb-1 text-[#65697A]">Stack Trace</p>
                <pre className="max-h-52 overflow-auto rounded-xl border border-[#E64980]/25 bg-[#FFF1F5] p-3 font-mono text-[11px] text-[#9F1239]">
                  {selectedEvent.stackTrace}
                </pre>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
