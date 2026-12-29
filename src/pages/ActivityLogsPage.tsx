import { useCallback, useEffect, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api, extractApiError, formatDateTime } from '../lib/api.ts';
import type { ActivityLogItem } from '../types/index.ts';
import {
  EmptyState,
  inputClass,
  PageHeader,
  secondaryBtnClass,
  SkeletonRows,
} from '../components/ui/Primitives.tsx';

const CATEGORIES = [
  'all',
  'auth',
  'application',
  'security',
  'incident',
  'alert',
  'error',
  'settings',
] as const;

export function ActivityLogsPage() {
  const { liveRevision, globalSearch } = useApp();
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('all');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (category !== 'all') params.set('category', category);
      const q = (search || globalSearch).trim();
      if (q) params.set('search', q);
      if (from) params.set('from', from);
      if (to) params.set('to', to);

      const res = await api.get<{
        logs: ActivityLogItem[];
        pagination: { page: number; pages: number; total: number };
      }>(`/monitor/activity?${params.toString()}`);
      setLogs(res.data.logs);
      setPages(res.data.pagination.pages);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load activity logs.'));
    } finally {
      setLoading(false);
    }
  }, [page, category, search, globalSearch, from, to]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs, liveRevision]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity Logs"
        description="Immutable audit trail recording logins, application lifecycle changes, API key rotations, alerts, and incident resolutions."
      />

      <div className="glass-panel grid grid-cols-1 gap-3 rounded-xl p-4 sm:grid-cols-2 lg:grid-cols-4">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search actor, action, app..."
          className={inputClass}
        />
        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value as (typeof CATEGORIES)[number]);
            setPage(1);
          }}
          className={`${inputClass} capitalize`}
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c === 'all' ? 'All categories' : c}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
          className={inputClass}
          aria-label="Start date"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
          className={inputClass}
          aria-label="End date"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-xs text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <SkeletonRows count={6} />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No audit events found"
          description="Activity logs are automatically recorded as your team signs in, registers apps, rotates keys, and resolves incidents."
        />
      ) : (
        <div className="glass-panel overflow-hidden rounded-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/8 text-[#65697A]">
                <tr>
                  <th className="px-5 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-5 py-3 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {logs.map((log) => (
                  <tr key={log._id} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-3 font-mono tabular-nums whitespace-nowrap text-[#65697A]">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-3 text-white">
                      {log.userName}
                      {log.applicationName && (
                        <span className="ml-1.5 text-[#65697A]">· {log.applicationName}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#B4A9FF]">{log.action}</td>
                    <td className="px-4 py-3 capitalize text-[#9295A5]">{log.category}</td>
                    <td className="px-5 py-3 text-[#D6D8E2]">{log.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-white/8 px-5 py-3 text-xs">
            <span className="font-mono tabular-nums text-[#65697A]">
              Page {page} / {pages}
            </span>
            <div className="flex gap-2">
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
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
                className={secondaryBtnClass}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
