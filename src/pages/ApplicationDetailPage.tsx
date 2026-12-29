import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, Pause, Play, Send } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractApiError, formatDateTime, formatRelativeTime } from '../lib/api.ts';
import type {
  AlertRule,
  Application,
  ErrorEventItem,
  IncidentItem,
  MonitoringEvent,
} from '../types/index.ts';
import {
  HealthText,
  MetricTile,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  SeverityText,
  SkeletonRows,
  StatusCodeText,
} from '../components/ui/Primitives.tsx';
import { TestTelemetryModal } from '../components/telemetry/TestTelemetryModal.tsx';

interface AppDetailResponse {
  application: Application;
  summary: {
    totalRequests: number;
    errorCount: number;
    errorRate: number;
    avgLatency: number;
    maxLatency: number;
    uptime: number | null;
  };
  recentEvents: MonitoringEvent[];
  openErrors: ErrorEventItem[];
  activeIncidents: IncidentItem[];
  alertRules: AlertRule[];
}

export function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { hasRole, liveRevision } = useApp();
  const { pushToast } = useToast();
  const [detail, setDetail] = useState<AppDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [testOpen, setTestOpen] = useState(false);

  const canWrite = hasRole('admin', 'developer');

  const loadDetail = useCallback(async () => {
    if (!id) return;
    try {
      const res = await api.get<AppDetailResponse>(`/apps/${id}`);
      setDetail(res.data);
    } catch (err) {
      pushToast('Failed to load application', extractApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [id, pushToast]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail, liveRevision]);

  const handleToggle = async () => {
    if (!detail) return;
    try {
      await api.put(`/apps/${detail.application._id}`, {
        monitoringEnabled: !detail.application.monitoringEnabled,
      });
      pushToast('Monitoring updated', undefined, 'info');
      loadDetail();
    } catch (err) {
      pushToast('Update failed', extractApiError(err), 'error');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <SkeletonRows count={6} />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-[#9295A5]">Application not found.</p>
        <button
          type="button"
          onClick={() => navigate('/applications')}
          className={`${secondaryBtnClass} mt-4`}
        >
          Back to Applications
        </button>
      </div>
    );
  }

  const { application: app, summary, recentEvents, openErrors, activeIncidents, alertRules } =
    detail;

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate('/applications')}
        className="inline-flex items-center gap-1.5 text-xs text-[#9295A5] transition-colors hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Applications
      </button>

      <PageHeader
        title={app.name}
        description={`${app.environment} · ${app.platform} · Key ${app.apiKeyPrefix} · Created ${formatDateTime(app.createdAt)}`}
        actions={
          <>
            {canWrite && (
              <button type="button" onClick={handleToggle} className={secondaryBtnClass}>
                {app.monitoringEnabled ? (
                  <>
                    <Pause className="h-3.5 w-3.5" /> Pause Monitoring
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" /> Enable Monitoring
                  </>
                )}
              </button>
            )}
            <button type="button" onClick={() => setTestOpen(true)} className={primaryBtnClass}>
              <Send className="h-3.5 w-3.5" />
              Send Test Telemetry
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-4 text-xs text-[#9295A5]">
        <HealthText status={app.healthStatus} />
        <span aria-hidden="true">·</span>
        <span>Monitoring: {app.monitoringEnabled ? 'Enabled' : 'Paused'}</span>
        <span aria-hidden="true">·</span>
        <span>Last activity: {formatRelativeTime(app.lastActivityAt)}</span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5 font-mono">
          <KeyRound className="h-3.5 w-3.5" /> {app.apiKeyPrefix}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Requests (24h)" value={summary.totalRequests.toLocaleString()} />
        <MetricTile
          label="Avg Latency"
          value={summary.totalRequests ? `${summary.avgLatency} ms` : '—'}
          meta={`Peak: ${summary.maxLatency} ms`}
        />
        <MetricTile
          label="Error Rate"
          value={summary.totalRequests ? `${summary.errorRate}%` : '—'}
          meta={`${summary.errorCount} failed`}
          tone={summary.errorRate >= 5 ? 'critical' : 'default'}
        />
        <MetricTile
          label="Uptime"
          value={summary.uptime !== null ? `${summary.uptime}%` : '—'}
          tone={summary.uptime !== null && summary.uptime >= 99 ? 'healthy' : 'default'}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="glass-panel rounded-xl p-5">
          <h2 className="font-display text-sm font-semibold text-white">Recent Events</h2>
          <div className="mt-4 overflow-x-auto">
            {recentEvents.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#65697A]">
                No telemetry received yet for this application.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/8 text-[#65697A]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Endpoint</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 text-right font-medium">Latency</th>
                    <th className="py-2 text-right font-medium">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {recentEvents.map((ev) => (
                    <tr key={ev._id}>
                      <td className="py-2 pr-3 font-mono text-[#D6D8E2]">
                        <span className="text-[#8B7CFF]">{ev.method}</span> {ev.endpoint}
                      </td>
                      <td className="py-2 pr-3">
                        <StatusCodeText code={ev.statusCode} />
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-[#9295A5]">
                        {ev.responseTime} ms
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-[#65697A]">
                        {formatRelativeTime(ev.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <div className="space-y-5">
          <section className="glass-panel rounded-xl p-5">
            <h2 className="font-display text-sm font-semibold text-white">Open Errors</h2>
            {openErrors.length === 0 ? (
              <p className="py-6 text-xs text-[#65697A]">No open grouped exceptions.</p>
            ) : (
              <div className="mt-3 divide-y divide-white/[0.05]">
                {openErrors.map((err) => (
                  <div key={err._id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">{err.errorType}</p>
                      <p className="truncate text-[#9295A5]">{err.endpoint} · {err.occurrenceCount}x</p>
                    </div>
                    <SeverityText severity={err.severity} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="glass-panel rounded-xl p-5">
            <h2 className="font-display text-sm font-semibold text-white">Active Incidents &amp; Rules</h2>
            <p className="mt-1 text-xs text-[#65697A]">
              {activeIncidents.length} active incident(s) · {alertRules.length} configured rule(s)
            </p>
            {activeIncidents.map((inc) => (
              <div key={inc._id} className="mt-3 flex items-center justify-between border-t border-white/6 pt-2.5 text-xs">
                <span className="truncate text-white">{inc.title}</span>
                <SeverityText severity={inc.severity} />
              </div>
            ))}
          </section>
        </div>
      </div>

      <TestTelemetryModal
        open={testOpen}
        onClose={() => setTestOpen(false)}
        defaultEnvironment={app.environment}
        applicationName={app.name}
        onSent={loadDetail}
      />
    </div>
  );
}
