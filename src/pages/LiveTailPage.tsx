import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Pause, Play, Radio, Search, Send, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api, appNameOf, formatDateTime } from '../lib/api.ts';
import type { LiveStreamEvent } from '../types/index.ts';
import {
  EmptyState,
  ExportButton,
  Modal,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  StatusCodeText,
} from '../components/ui/Primitives.tsx';
import {
  APPLE_SPRING,
  IndeterminateBar,
  RUBBER_SPRING,
  ScrollReveal,
} from '../components/ui/AppleMotion.tsx';
import { TestTelemetryModal } from '../components/telemetry/TestTelemetryModal.tsx';

type FilterMode = 'all' | '2xx' | '4xx' | '5xx' | 'slow';

const FILTERS: Array<{ id: FilterMode; label: string }> = [
  { id: 'all', label: 'All Events' },
  { id: '2xx', label: '2xx OK' },
  { id: '4xx', label: '4xx Client' },
  { id: '5xx', label: '5xx Server' },
  { id: 'slow', label: 'Slow >800ms' },
];

export function LiveTailPage() {
  const { socketConnected, liveEvents, timeRange } = useApp();
  const [events, setEvents] = useState<LiveStreamEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<LiveStreamEvent | null>(null);
  const [testOpen, setTestOpen] = useState(false);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await api.get<{ events: LiveStreamEvent[] }>('/monitor/live-stream?limit=50');
      setEvents(res.data.events);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Merge incoming real-time Socket.IO events seamlessly when not paused
  useEffect(() => {
    if (paused || liveEvents.length === 0) return;
    setEvents((prev) => {
      const seen = new Set(prev.map((e) => e._id));
      const fresh = liveEvents.filter((e) => !seen.has(e._id));
      if (fresh.length === 0) return prev;
      return [...fresh, ...prev].slice(0, 120);
    });
  }, [liveEvents, paused]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (filter === '2xx' && (ev.statusCode < 200 || ev.statusCode >= 300)) return false;
      if (filter === '4xx' && (ev.statusCode < 400 || ev.statusCode >= 500)) return false;
      if (filter === '5xx' && ev.statusCode < 500) return false;
      if (filter === 'slow' && ev.responseTime < 800) return false;
      if (q) {
        const appLabel = ev.applicationName || appNameOf(ev.applicationId);
        return (
          ev.endpoint.toLowerCase().includes(q) ||
          ev.method.toLowerCase().includes(q) ||
          appLabel.toLowerCase().includes(q) ||
          (ev.message || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [events, filter, search]);

  return (
    <div className="space-y-6">
      <IndeterminateBar active={loading} />
      <PageHeader
        title="Live Tail"
        description="Real-time telemetry event stream delivered straight from Socket.IO and MongoDB. Pause, filter, inspect payloads, or send a live test burst."
        actions={
          <>
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.94 }}
              transition={RUBBER_SPRING}
              onClick={() => setPaused((p) => !p)}
              className={secondaryBtnClass}
            >
              {paused ? <Play className="h-3.5 w-3.5 text-[#058855]" /> : <Pause className="h-3.5 w-3.5 text-[#D97706]" />}
              {paused ? 'Resume Stream' : 'Pause Stream'}
            </motion.button>
            <button
              type="button"
              onClick={() => setEvents([])}
              className={secondaryBtnClass}
              title="Clear visible buffer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
            <ExportButton type="events" range={timeRange} format="csv" label="Export CSV" />
            <button type="button" onClick={() => setTestOpen(true)} className={primaryBtnClass}>
              <Send className="h-3.5 w-3.5" />
              Fire Live Event
            </button>
          </>
        }
      />

      {/* Filter & Stream Controls Bar */}
      <ScrollReveal>
        <div className="glass-panel flex flex-col gap-3 rounded-[24px] p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-[#1D1D1F]/10 bg-white/70 p-1 shadow-sm backdrop-blur-xl">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`relative rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active ? 'btn-solid-primary text-white' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="livetail-filter-pill"
                      transition={APPLE_SPRING}
                      className="liquid-btn-primary absolute inset-0 -z-10 rounded-full"
                    />
                  )}
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <div className="relative flex-1 lg:w-64">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter endpoint, app, verb..."
                className="h-9 w-full rounded-full border border-[#1D1D1F]/12 bg-white/80 pl-9 pr-4 text-xs text-[#1D1D1F] placeholder-[#86868B] outline-none focus:border-[#0071E3] focus:bg-white"
              />
            </div>

            <div className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#1D1D1F]/10 bg-white/80 px-3 py-1.5 text-xs font-semibold text-[#1D1D1F] backdrop-blur-xl">
              <span
                className={`h-2 w-2 rounded-full ${
                  paused
                    ? 'bg-amber-500'
                    : socketConnected
                      ? 'animate-pulse bg-emerald-500'
                      : 'bg-[#86868B]'
                }`}
              />
              {paused ? 'Paused' : socketConnected ? 'Live' : 'Connecting'}
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* Streaming Feed */}
      {filtered.length === 0 && !loading ? (
        <EmptyState
          icon={Radio}
          title="Listening for incoming telemetry"
          description="Keep this tab open and send telemetry from your application or click Fire Live Event to watch real HTTP requests stream in instantaneously."
          action={
            <button type="button" onClick={() => setTestOpen(true)} className={primaryBtnClass}>
              <Send className="h-3.5 w-3.5" />
              Fire Live Event
            </button>
          }
        />
      ) : (
        <ScrollReveal delay={0.04}>
          <div className="glass-panel overflow-hidden rounded-[26px]">
            <div className="flex items-center justify-between border-b border-[#1D1D1F]/8 px-5 py-3.5">
              <h2 className="font-display text-sm font-bold text-[#1D1D1F]">
                Event Stream ({filtered.length})
              </h2>
              <span className="font-mono text-[11px] text-[#86868B]">
                Click any row to inspect payload
              </span>
            </div>
            <div className="divide-y divide-[#1D1D1F]/[0.06]">
              <AnimatePresence initial={false}>
                {filtered.map((ev) => {
                  const isErr = ev.statusCode >= 400 || ev.isError;
                  const isSlow = ev.responseTime >= 800;
                  const appLabel = ev.applicationName || appNameOf(ev.applicationId);
                  return (
                    <motion.button
                      key={ev._id}
                      type="button"
                      layout
                      initial={{ opacity: 0, y: -12, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={APPLE_SPRING}
                      onClick={() => setSelected(ev)}
                      className={`flex w-full flex-col gap-2 px-5 py-3.5 text-left transition-colors hover:bg-[#0071E3]/[0.04] sm:flex-row sm:items-center sm:justify-between ${
                        isErr ? 'bg-[#E64980]/[0.03]' : isSlow ? 'bg-[#D97706]/[0.03]' : ''
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                            ev.method === 'POST'
                              ? 'bg-[#7C5CFA]/12 text-[#5E43F3]'
                              : ev.method === 'DELETE'
                                ? 'bg-[#E64980]/12 text-[#C81E45]'
                                : ev.method === 'PUT' || ev.method === 'PATCH'
                                  ? 'bg-[#D97706]/12 text-[#B45309]'
                                  : 'bg-[#0071E3]/12 text-[#0071E3]'
                          }`}
                        >
                          {ev.method}
                        </span>
                        <span className="truncate font-mono text-xs font-medium text-[#1D1D1F]">
                          {ev.endpoint}
                        </span>
                        <StatusCodeText code={ev.statusCode} />
                        <span className="text-[11px] text-[#86868B]">
                          {appLabel} · {ev.environment}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-4 font-mono text-xs tabular-nums">
                        <span
                          className={`font-semibold ${
                            isSlow ? 'text-[#B45309]' : 'text-[#058855]'
                          }`}
                        >
                          {ev.responseTime} ms
                        </span>
                        <span className="text-[11px] text-[#86868B]">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
        </ScrollReveal>
      )}

      {/* Event Detail Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Live Event Payload"
        subtitle={selected ? `${selected.method} ${selected.endpoint}` : undefined}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[#1D1D1F]/8 bg-[#F4F5F9] p-4">
              <div>
                <p className="text-[#86868B]">Application</p>
                <p className="mt-1 font-semibold text-[#1D1D1F]">
                  {selected.applicationName || appNameOf(selected.applicationId)}
                </p>
              </div>
              <div>
                <p className="text-[#86868B]">Environment</p>
                <p className="mt-1 capitalize font-semibold text-[#1D1D1F]">
                  {selected.environment}
                </p>
              </div>
              <div>
                <p className="text-[#86868B]">HTTP Status</p>
                <p className="mt-1">
                  <StatusCodeText code={selected.statusCode} />
                </p>
              </div>
              <div>
                <p className="text-[#86868B]">Latency</p>
                <p className="mt-1 font-mono font-semibold text-[#1D1D1F]">
                  {selected.responseTime} ms
                </p>
              </div>
            </div>
            <div>
              <p className="mb-1 text-[#86868B]">Timestamp</p>
              <p className="font-mono text-[#1D1D1F]">{formatDateTime(selected.timestamp)}</p>
            </div>
            {selected.message && (
              <div>
                <p className="mb-1 text-[#86868B]">Message</p>
                <p className="rounded-2xl border border-[#1D1D1F]/8 bg-[#F4F5F9] p-3 text-[#1D1D1F]">
                  {selected.message}
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>

      <TestTelemetryModal
        open={testOpen}
        onClose={() => setTestOpen(false)}
        onSent={loadBootstrap}
      />
    </div>
  );
}
