import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CheckCircle2, Eye } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, appNameOf, extractApiError, formatDateTime, formatRelativeTime } from '../lib/api.ts';
import type { Application, ErrorEventItem, ErrorStatus, SeverityLevel } from '../types/index.ts';
import {
  EmptyState,
  ExportButton,
  inputClass,
  MetricTile,
  Modal,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  SeverityText,
  SkeletonRows,
} from '../components/ui/Primitives.tsx';
import { ScrollReveal } from '../components/ui/AppleMotion.tsx';

interface ErrorsResponse {
  errors: ErrorEventItem[];
  summary: { open: number; acknowledged: number; resolved: number; totalOccurrences: number };
  topExceptions: Array<{ name: string; count: number }>;
}

export function ErrorIntelligencePage() {
  const { timeRange, liveRevision, globalSearch, hasRole } = useApp();
  const { pushToast } = useToast();
  const [apps, setApps] = useState<Application[]>([]);
  const [applicationId, setApplicationId] = useState('');
  const [status, setStatus] = useState<'all' | ErrorStatus>('all');
  const [severity, setSeverity] = useState<'all' | SeverityLevel>('all');
  const [data, setData] = useState<ErrorsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ErrorEventItem | null>(null);
  const [updating, setUpdating] = useState(false);

  const canAct = hasRole('admin', 'developer', 'support');

  useEffect(() => {
    api.get<{ applications: Application[] }>('/apps').then((r) => setApps(r.data.applications)).catch(() => {});
  }, [liveRevision]);

  const loadErrors = useCallback(async () => {
    try {
      const params = new URLSearchParams({ range: timeRange });
      if (applicationId) params.set('applicationId', applicationId);
      if (status !== 'all') params.set('status', status);
      if (severity !== 'all') params.set('severity', severity);
      if (globalSearch.trim()) params.set('search', globalSearch.trim());
      const res = await api.get<ErrorsResponse>(`/errors?${params.toString()}`);
      setData(res.data);
    } catch (err) {
      pushToast('Failed to load errors', extractApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [timeRange, applicationId, status, severity, globalSearch, pushToast]);

  useEffect(() => {
    loadErrors();
  }, [loadErrors, liveRevision]);

  const updateErrorStatus = async (errorId: string, nextStatus: ErrorStatus) => {
    setUpdating(true);
    try {
      const res = await api.patch<{ error: ErrorEventItem }>(`/errors/${errorId}`, {
        status: nextStatus,
      });
      pushToast('Error updated', `Marked as ${nextStatus}.`, 'success');
      if (selected && selected._id === errorId) {
        setSelected({ ...selected, status: res.data.error.status });
      }
      loadErrors();
    } catch (err) {
      pushToast('Update failed', extractApiError(err), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const summary = data?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Error Intelligence"
        description="Fingerprinted exception grouping, stack trace inspection, occurrence frequency, and resolution workflows."
        actions={
          <>
            <ExportButton type="errors" range={timeRange} format="csv" label="Export CSV" />
            <ExportButton type="errors" range={timeRange} format="json" label="JSON" />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile
          label="Open Error Groups"
          value={summary?.open ?? 0}
          tone={(summary?.open || 0) > 0 ? 'critical' : 'default'}
        />
        <MetricTile label="Acknowledged" value={summary?.acknowledged ?? 0} tone="warning" />
        <MetricTile label="Resolved" value={summary?.resolved ?? 0} tone="healthy" />
        <MetricTile label="Total Occurrences" value={(summary?.totalOccurrences || 0).toLocaleString()} />
      </div>

      {/* Filters */}
      <div className="glass-panel grid grid-cols-1 gap-3 rounded-xl p-4 sm:grid-cols-3">
        <select value={applicationId} onChange={(e) => setApplicationId(e.target.value)} className={inputClass}>
          <option value="">All applications</option>
          {apps.map((a) => (
            <option key={a._id} value={a._id}>
              {a.name}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as 'all' | ErrorStatus)}
          className={inputClass}
        >
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="resolved">Resolved</option>
        </select>

        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value as 'all' | SeverityLevel)}
          className={inputClass}
        >
          <option value="all">All severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>

      {data && data.topExceptions.length > 0 && (
        <section className="glass-panel rounded-xl p-5">
          <h2 className="font-display text-sm font-semibold text-white">Frequently Occurring Exceptions</h2>
          <div className="mt-4 h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.topExceptions} layout="vertical">
                <CartesianGrid stroke="rgba(29,29,31,0.07)" horizontal={false} />
                <XAxis type="number" stroke="#86868B" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" stroke="#6E6E73" fontSize={11} width={160} tickLine={false} axisLine={false} />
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
                <Bar dataKey="count" name="Occurrences" fill="#E64980" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {loading ? (
        <SkeletonRows count={5} />
      ) : !data || data.errors.length === 0 ? (
        <EmptyState
          icon={AlertTriangle}
          title="No errors captured in this window"
          description="Exceptions and HTTP 5xx events ingested via POST /api/monitor/events are automatically grouped by fingerprint here."
        />
      ) : (
        <ScrollReveal>
          <div className="glass-panel overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/8 text-[#65697A]">
                <tr>
                  <th className="px-5 py-3 font-medium">Exception</th>
                  <th className="px-4 py-3 font-medium">Severity</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Count</th>
                  <th className="px-4 py-3 text-right font-medium">Last seen</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {data.errors.map((err) => (
                  <tr key={err._id} className="hover:bg-white/[0.025]">
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setSelected(err)}
                        className="text-left focus:outline-none"
                      >
                        <p className="font-medium text-white hover:text-[#B4A9FF]">{err.errorType}</p>
                        <p className="mt-0.5 max-w-md truncate text-[#9295A5]">{err.message}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-[#65697A]">
                          {appNameOf(err.applicationId)} · {err.method} {err.endpoint}
                        </p>
                      </button>
                    </td>
                    <td className="px-4 py-3.5">
                      <SeverityText severity={err.severity} />
                    </td>
                    <td className="px-4 py-3.5 capitalize text-[#D6D8E2]">{err.status}</td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-white">
                      {err.occurrenceCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#65697A]">
                      {formatRelativeTime(err.lastOccurrence)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelected(err)}
                          className="rounded-lg p-1.5 text-[#9295A5] hover:bg-white/5 hover:text-white"
                          title="Inspect stack trace"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {canAct && err.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => updateErrorStatus(err._id, 'resolved')}
                            className="rounded-lg p-1.5 text-[#9295A5] hover:bg-emerald-500/10 hover:text-emerald-400"
                            title="Resolve error"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </ScrollReveal>
      )}

      {/* Stack trace inspection modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.errorType || 'Error Detail'}
        subtitle={selected ? `${appNameOf(selected.applicationId)} · ${selected.method} ${selected.endpoint}` : undefined}
        maxWidth="max-w-2xl"
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-[#9295A5]">
              <SeverityText severity={selected.severity} />
              <span>·</span>
              <span className="capitalize">Status: {selected.status}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">{selected.occurrenceCount} occurrence(s)</span>
              <span>·</span>
              <span>First: {formatDateTime(selected.firstOccurrence)}</span>
            </div>

            <div className="rounded-xl border border-white/8 bg-[#080A10]/70 p-3.5 text-[#D6D8E2]">
              {selected.message}
            </div>

            <div>
              <p className="mb-1.5 font-medium text-[#9295A5]">Sanitized Stack Trace</p>
              <pre className="max-h-64 overflow-auto rounded-xl border border-[#E64980]/25 bg-[#FFF1F5] p-4 font-mono text-[11px] leading-relaxed text-[#9F1239]">
                {selected.stackTrace || 'No stack trace attached to this event.'}
              </pre>
            </div>

            {canAct && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/8 pt-4">
                {selected.status !== 'acknowledged' && selected.status !== 'resolved' && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => updateErrorStatus(selected._id, 'acknowledged')}
                    className={secondaryBtnClass}
                  >
                    Acknowledge
                  </button>
                )}
                {selected.status !== 'resolved' ? (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => updateErrorStatus(selected._id, 'resolved')}
                    className={primaryBtnClass}
                  >
                    Mark Resolved
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => updateErrorStatus(selected._id, 'open')}
                    className={secondaryBtnClass}
                  >
                    Reopen
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
