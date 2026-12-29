import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api, extractApiError, formatRelativeTime } from '../lib/api.ts';
import type { SloReport } from '../types/index.ts';
import {
  EmptyState,
  ExportButton,
  HealthText,
  MetricTile,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  SkeletonRows,
} from '../components/ui/Primitives.tsx';
import {
  APPLE_SPRING,
  IndeterminateBar,
  PulseConfirmButton,
  ScrollReveal,
} from '../components/ui/AppleMotion.tsx';
import { TestTelemetryModal } from '../components/telemetry/TestTelemetryModal.tsx';

const SLO_TARGETS = [99, 99.5, 99.9, 99.95];

export function StatusSloPage() {
  const { timeRange, liveRevision } = useApp();
  const navigate = useNavigate();
  const [target, setTarget] = useState(99.9);
  const [data, setData] = useState<SloReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshState, setRefreshState] = useState<'idle' | 'loading' | 'confirmed'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [testOpen, setTestOpen] = useState(false);

  const loadSlo = useCallback(
    async (fromButton = false) => {
      setError(null);
      if (fromButton) setRefreshState('loading');
      try {
        const res = await api.get<SloReport>(`/monitor/slo?range=${timeRange}&target=${target}`);
        setData(res.data);
        if (fromButton) {
          setRefreshState('confirmed');
          window.setTimeout(() => setRefreshState('idle'), 1400);
        }
      } catch (err) {
        setError(extractApiError(err, 'Unable to compute SLO status.'));
        if (fromButton) setRefreshState('idle');
      } finally {
        setLoading(false);
      }
    },
    [timeRange, target]
  );

  useEffect(() => {
    loadSlo(false);
  }, [loadSlo, liveRevision]);

  const summary = data?.summary;
  const allOperational =
    summary && summary.downCount === 0 && summary.degradedCount === 0 && summary.totalServices > 0;
  const hasIssue = summary && (summary.downCount > 0 || summary.degradedCount > 0);

  return (
    <div className="space-y-6">
      <IndeterminateBar active={loading} />
      <PageHeader
        title="Status & SLO Health"
        description={`Apple System Status–inspired uptime wall tracking real availability, Apdex satisfaction, and error budgets against a ${target}% target over ${timeRange}.`}
        actions={
          <>
            <PulseConfirmButton
              variant="secondary"
              state={refreshState}
              idleLabel="Refresh"
              loadingLabel="Checking..."
              confirmedLabel="Updated"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => loadSlo(true)}
            />
            <ExportButton type="events" range={timeRange} format="csv" label="Export CSV" />
            <ExportButton type="events" range={timeRange} format="json" label="JSON" />
            <button type="button" onClick={() => setTestOpen(true)} className={primaryBtnClass}>
              <Send className="h-3.5 w-3.5" />
              Send Test Telemetry
            </button>
          </>
        }
      />

      {/* Overall System Status Banner */}
      <ScrollReveal>
        <div
          className={`glass-panel overflow-hidden rounded-[26px] p-6 sm:p-7 ${
            hasIssue
              ? 'glass-tint-amber'
              : allOperational
                ? 'glass-tint-emerald'
                : 'glass-tint-cyan'
          }`}
        >
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div
                className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-lg ${
                  hasIssue
                    ? 'bg-gradient-to-br from-amber-500 to-rose-500 shadow-amber-500/25'
                    : allOperational
                      ? 'bg-gradient-to-br from-emerald-500 to-teal-500 shadow-emerald-500/25'
                      : 'bg-gradient-to-br from-[#0071E3] to-[#7C5CFA] shadow-[#0071E3]/25'
                }`}
              >
                {hasIssue ? (
                  <AlertTriangle className="h-6 w-6" />
                ) : allOperational ? (
                  <CheckCircle2 className="h-6 w-6" />
                ) : (
                  <HeartPulse className="h-6 w-6" />
                )}
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-[#1D1D1F]">
                  {summary?.totalServices === 0
                    ? 'No services registered yet'
                    : summary?.downCount
                      ? `${summary.downCount} service${summary.downCount > 1 ? 's' : ''} experiencing outage`
                      : summary?.degradedCount
                        ? `${summary.degradedCount} service${summary.degradedCount > 1 ? 's' : ''} degraded`
                        : allOperational
                          ? 'All systems operational'
                          : 'Awaiting live telemetry'}
                </h2>
                <p className="mt-1 text-sm text-[#6E6E73]">
                  {summary?.overallAvailability !== null && summary?.overallAvailability !== undefined
                    ? `Measured ${summary.overallAvailability}% availability across ${summary.totalServices} service(s).`
                    : 'Send telemetry from connected applications to begin computing SLA uptime and error budgets.'}
                </p>
              </div>
            </div>

            {/* Morphing SLO Target selector */}
            <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#1D1D1F]/10 bg-white/70 p-1 shadow-sm backdrop-blur-xl">
              {SLO_TARGETS.map((val) => {
                const active = target === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setTarget(val)}
                    className={`relative rounded-full px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                      active ? 'btn-solid-primary text-white' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="slo-target-pill"
                        transition={APPLE_SPRING}
                        className="liquid-btn-primary absolute inset-0 -z-10 rounded-full"
                      />
                    )}
                    {val}%
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ScrollReveal>

      {error && (
        <div className="glass-panel rounded-2xl border border-[#E64980]/30 bg-[#FFF1F5] p-4 text-xs text-[#C81E45]">
          {error}
        </div>
      )}

      {/* 4 Key SLO KPI Tiles */}
      <ScrollReveal delay={0.05}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricTile
            label="Overall Availability"
            value={
              summary?.overallAvailability !== null && summary?.overallAvailability !== undefined
                ? `${summary.overallAvailability}%`
                : '—'
            }
            meta={`Target SLO: ${target}%`}
            tone={
              summary?.overallAvailability != null && summary.overallAvailability >= target
                ? 'healthy'
                : summary?.overallAvailability != null
                  ? 'warning'
                  : 'default'
            }
            tint="emerald"
          />
          <MetricTile
            label="Mean Apdex Score"
            value={
              summary?.overallApdex !== null && summary?.overallApdex !== undefined
                ? summary.overallApdex
                : '—'
            }
            meta="Satisfaction threshold: 300 ms"
            tone="accent"
            tint="teal"
          />
          <MetricTile
            label="Healthy Services"
            value={summary?.healthyCount ?? 0}
            meta={`of ${summary?.totalServices ?? 0} registered`}
            tint="cyan"
          />
          <MetricTile
            label="Active Incidents"
            value={summary?.activeIncidents ?? 0}
            meta="Open or acknowledged alerts"
            tone={(summary?.activeIncidents || 0) > 0 ? 'critical' : 'healthy'}
            tint={(summary?.activeIncidents || 0) > 0 ? 'rose' : 'violet'}
          />
        </div>
      </ScrollReveal>

      {/* Per-service 24-bar Uptime Timelines */}
      {loading ? (
        <SkeletonRows count={4} />
      ) : !data || data.services.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="Register an application to track SLOs"
          description="Once registered, each application receives a live 24-segment availability bar, Apdex user satisfaction score, and automated error budget tracker."
          action={
            <button
              type="button"
              onClick={() => navigate('/applications')}
              className={primaryBtnClass}
            >
              Register Application
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {data.services.map((svc, idx) => (
            <ScrollReveal key={svc._id} delay={Math.min(idx * 0.05, 0.25)}>
              <div className="glass-panel rounded-[26px] p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/applications/${svc._id}`)}
                        className="font-display text-base font-bold text-[#1D1D1F] transition-colors hover:text-[#0071E3]"
                      >
                        {svc.name}
                      </button>
                      <HealthText status={svc.healthStatus} />
                      <span className="rounded-full bg-[#1D1D1F]/[0.05] px-2.5 py-0.5 text-[11px] font-medium capitalize text-[#6E6E73]">
                        {svc.environment}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#86868B]">
                      {svc.platform} · Last activity {formatRelativeTime(svc.lastActivityAt)} ·{' '}
                      {svc.totalRequests.toLocaleString()} request(s)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 text-right">
                    <div>
                      <p className="text-[11px] font-medium text-[#86868B]">Availability</p>
                      <p className="font-mono text-sm font-bold tabular-nums text-[#1D1D1F]">
                        {svc.availability !== null ? `${svc.availability}%` : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#86868B]">Apdex</p>
                      <p className="font-mono text-sm font-bold tabular-nums text-[#0071E3]">
                        {svc.apdex !== null ? svc.apdex.toFixed(2) : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#86868B]">p50 / p95</p>
                      <p className="font-mono text-sm font-bold tabular-nums text-[#6E6E73]">
                        {svc.totalRequests > 0 ? `${svc.p50Latency} / ${svc.p95Latency} ms` : '—'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 24-slot Liquid Glass colorful uptime bars */}
                <div className="mt-5">
                  <div className="grid grid-cols-12 gap-1.5 sm:grid-cols-[repeat(24,minmax(0,1fr))]">
                    {svc.timeline.map((slot) => {
                      const barColor =
                        slot.status === 'healthy'
                          ? 'bg-gradient-to-t from-emerald-500 to-teal-400 shadow-[0_2px_8px_rgba(14,167,110,0.28)]'
                          : slot.status === 'degraded'
                            ? 'bg-gradient-to-t from-amber-500 to-yellow-400 shadow-[0_2px_8px_rgba(217,119,6,0.28)]'
                            : slot.status === 'down'
                              ? 'bg-gradient-to-t from-rose-600 to-pink-400 shadow-[0_2px_8px_rgba(230,73,128,0.28)]'
                              : 'bg-[#1D1D1F]/[0.07]';
                      const labelTime = new Date(slot.timestamp).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                      return (
                        <motion.div
                          key={slot.index}
                          whileHover={{ scaleY: 1.24, y: -2 }}
                          title={
                            slot.total > 0
                              ? `${labelTime} — ${slot.availability}% (${slot.total} req, ${slot.errors} err)`
                              : `${labelTime} — No telemetry`
                          }
                          className={`h-8 cursor-default rounded-full transition-opacity ${barColor}`}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#86868B]">
                    <span>Window start ({timeRange})</span>
                    <span className="inline-flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" /> Healthy
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-amber-500" /> Degraded
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-rose-500" /> Down
                      </span>
                    </span>
                    <span>Now</span>
                  </div>
                </div>

                {/* Error budget progress bar */}
                <div className="mt-5 border-t border-[#1D1D1F]/7 pt-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#6E6E73]">
                      <Activity className="h-3.5 w-3.5 text-[#7C5CFA]" />
                      Error budget remaining ({target}% SLO)
                    </span>
                    <span className="font-mono font-bold tabular-nums text-[#1D1D1F]">
                      {svc.errorBudgetRemaining}%
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#1D1D1F]/[0.06]">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${svc.errorBudgetRemaining}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      className={`h-full rounded-full ${
                        svc.errorBudgetRemaining >= 60
                          ? 'bg-gradient-to-r from-[#0071E3] via-[#0EA76E] to-[#00C7BE]'
                          : svc.errorBudgetRemaining >= 25
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                            : 'bg-gradient-to-r from-rose-500 to-pink-500'
                      }`}
                    />
                  </div>
                </div>

                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={() => navigate(`/applications/${svc._id}`)}
                    className={secondaryBtnClass}
                  >
                    Inspect Service Details
                  </button>
                </div>
              </div>
            </ScrollReveal>
          ))}
        </div>
      )}

      <TestTelemetryModal
        open={testOpen}
        onClose={() => setTestOpen(false)}
        onSent={() => loadSlo(false)}
      />
    </div>
  );
}
