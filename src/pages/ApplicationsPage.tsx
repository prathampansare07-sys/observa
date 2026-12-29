import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Boxes,
  Check,
  Copy,
  KeyRound,
  Pause,
  Pencil,
  Play,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractApiError, formatRelativeTime } from '../lib/api.ts';
import type { Application, EnvironmentType } from '../types/index.ts';
import {
  ConfirmDialog,
  EmptyState,
  HealthText,
  inputClass,
  Modal,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  SkeletonRows,
} from '../components/ui/Primitives.tsx';
import { TestTelemetryModal } from '../components/telemetry/TestTelemetryModal.tsx';

export function ApplicationsPage() {
  const { hasRole, liveRevision, globalSearch } = useApp();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [apps, setApps] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [envFilter, setEnvFilter] = useState<'all' | EnvironmentType>('all');
  const [search, setSearch] = useState('');

  // Create / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<Application | null>(null);
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formEnv, setFormEnv] = useState<EnvironmentType>('production');
  const [formPlatform, setFormPlatform] = useState('Node.js / Express');
  const [saving, setSaving] = useState(false);

  // One-time API key reveal modal
  const [revealedKey, setRevealedKey] = useState<{ app: Application; key: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [testModal, setTestModal] = useState<{ app: Application; key?: string } | null>(null);

  // Confirm dialogs
  const [deleteTarget, setDeleteTarget] = useState<Application | null>(null);
  const [regenTarget, setRegenTarget] = useState<Application | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const canWrite = hasRole('admin', 'developer');
  const canDelete = hasRole('admin');

  const loadApps = useCallback(async () => {
    try {
      const res = await api.get<{ applications: Application[] }>('/apps');
      setApps(res.data.applications);
    } catch (err) {
      pushToast('Load failed', extractApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadApps();
  }, [loadApps, liveRevision]);

  const openCreate = () => {
    setEditingApp(null);
    setFormName('');
    setFormDesc('');
    setFormEnv('production');
    setFormPlatform('Node.js / Express');
    setFormOpen(true);
  };

  const openEdit = (app: Application) => {
    setEditingApp(app);
    setFormName(app.name);
    setFormDesc(app.description);
    setFormEnv(app.environment);
    setFormPlatform(app.platform);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    setSaving(true);
    try {
      if (editingApp) {
        await api.put(`/apps/${editingApp._id}`, {
          name: formName.trim(),
          description: formDesc.trim(),
          environment: formEnv,
          platform: formPlatform.trim(),
        });
        pushToast('Application updated', `"${formName.trim()}" saved.`, 'success');
      } else {
        const res = await api.post<{ application: Application; apiKey: string }>('/apps', {
          name: formName.trim(),
          description: formDesc.trim(),
          environment: formEnv,
          platform: formPlatform.trim(),
        });
        setRevealedKey({ app: res.data.application, key: res.data.apiKey });
        pushToast('Application registered', 'Copy your one-time API key now.', 'success');
      }
      setFormOpen(false);
      loadApps();
    } catch (err) {
      pushToast('Save failed', extractApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleMonitoring = async (app: Application) => {
    try {
      await api.put(`/apps/${app._id}`, { monitoringEnabled: !app.monitoringEnabled });
      pushToast(
        app.monitoringEnabled ? 'Monitoring paused' : 'Monitoring enabled',
        `"${app.name}" updated.`,
        'info'
      );
      loadApps();
    } catch (err) {
      pushToast('Update failed', extractApiError(err), 'error');
    }
  };

  const handleRegenerate = async () => {
    if (!regenTarget) return;
    setActionBusy(true);
    try {
      const res = await api.post<{ application: Application; apiKey: string }>(
        `/apps/${regenTarget._id}/regenerate-key`
      );
      setRegenTarget(null);
      setRevealedKey({ app: res.data.application, key: res.data.apiKey });
      pushToast('API key regenerated', 'The previous key has been revoked.', 'warning');
      loadApps();
    } catch (err) {
      pushToast('Regeneration failed', extractApiError(err), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionBusy(true);
    try {
      await api.delete(`/apps/${deleteTarget._id}`);
      pushToast('Application deleted', `"${deleteTarget.name}" removed.`, 'info');
      setDeleteTarget(null);
      loadApps();
    } catch (err) {
      pushToast('Delete failed', extractApiError(err), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();
  const filtered = apps.filter((app) => {
    if (envFilter !== 'all' && app.environment !== envFilter) return false;
    if (effectiveSearch) {
      return (
        app.name.toLowerCase().includes(effectiveSearch) ||
        app.platform.toLowerCase().includes(effectiveSearch) ||
        app.description.toLowerCase().includes(effectiveSearch)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Applications"
        description="Register services, manage SHA-256 hashed ingestion API keys, and inspect per-application health."
        actions={
          canWrite && (
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              <Plus className="h-3.5 w-3.5" />
              Register Application
            </button>
          )
        }
      />

      {/* Filter toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 rounded-full border border-[#1D1D1F]/10 bg-white/70 p-1 shadow-sm backdrop-blur-xl">
          {(['all', 'production', 'staging', 'development'] as const).map((env) => (
            <button
              key={env}
              type="button"
              onClick={() => setEnvFilter(env)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize whitespace-nowrap transition-all ${
                envFilter === env
                  ? 'liquid-btn liquid-btn-primary btn-solid-primary text-white'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              {env}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter applications..."
          className={`${inputClass} sm:w-64`}
        />
      </div>

      {/* Applications list */}
      {loading ? (
        <SkeletonRows count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title={apps.length === 0 ? 'No applications registered yet' : 'No matching applications'}
          description={
            apps.length === 0
              ? 'Create your first application to receive an independent API key for real telemetry ingestion.'
              : 'Try adjusting your environment filter or search term.'
          }
          action={
            apps.length === 0 && canWrite ? (
              <button type="button" onClick={openCreate} className={primaryBtnClass}>
                <Plus className="h-3.5 w-3.5" />
                Register Application
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="glass-panel overflow-hidden rounded-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/8 text-[#65697A]">
                <tr>
                  <th className="px-5 py-3 font-medium">Application</th>
                  <th className="px-4 py-3 font-medium">Health</th>
                  <th className="px-4 py-3 font-medium">API Key</th>
                  <th className="px-4 py-3 text-right font-medium">Requests (24h)</th>
                  <th className="px-4 py-3 text-right font-medium">Avg latency</th>
                  <th className="px-4 py-3 text-right font-medium">Error rate</th>
                  <th className="px-4 py-3 text-right font-medium">Last activity</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filtered.map((app) => (
                  <tr
                    key={app._id}
                    className="transition-colors hover:bg-white/[0.025]"
                  >
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/applications/${app._id}`)}
                        className="text-left focus:outline-none"
                      >
                        <p className="font-medium text-white hover:text-[#B4A9FF]">{app.name}</p>
                        <p className="mt-0.5 text-[11px] text-[#65697A]">
                          {app.environment} · {app.platform} ·{' '}
                          {app.monitoringEnabled ? 'Active' : 'Paused'}
                        </p>
                      </button>
                    </td>
                    <td className="px-4 py-3.5">
                      <HealthText status={app.healthStatus} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-[#9295A5]">
                      {app.apiKeyPrefix}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#D6D8E2]">
                      {(app.metrics?.requests24h || 0).toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#9295A5]">
                      {app.metrics?.requests24h ? `${app.metrics.avgLatency} ms` : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#9295A5]">
                      {app.metrics?.requests24h ? `${app.metrics.errorRate}%` : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#65697A]">
                      {formatRelativeTime(app.lastActivityAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setTestModal({ app })}
                          title="Send test telemetry"
                          className="rounded-lg p-1.5 text-[#9295A5] transition-colors hover:bg-white/5 hover:text-[#B4A9FF]"
                        >
                          <Send className="h-3.5 w-3.5" />
                        </button>
                        {canWrite && (
                          <>
                            <button
                              type="button"
                              onClick={() => toggleMonitoring(app)}
                              title={app.monitoringEnabled ? 'Pause monitoring' : 'Enable monitoring'}
                              className="rounded-lg p-1.5 text-[#9295A5] transition-colors hover:bg-white/5 hover:text-white"
                            >
                              {app.monitoringEnabled ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setRegenTarget(app)}
                              title="Regenerate API key"
                              className="rounded-lg p-1.5 text-[#9295A5] transition-colors hover:bg-white/5 hover:text-amber-400"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(app)}
                              title="Edit application"
                              className="rounded-lg p-1.5 text-[#9295A5] transition-colors hover:bg-white/5 hover:text-white"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(app)}
                            title="Delete application"
                            className="rounded-lg p-1.5 text-[#9295A5] transition-colors hover:bg-red-500/10 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
      )}

      {/* Create / Edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingApp ? 'Edit Application' : 'Register Application'}
        subtitle={
          editingApp
            ? 'Update service details and environment classification.'
            : 'Generates a unique, one-time ingestion API key stored as a SHA-256 hash.'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Application name</label>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="Payments API"
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Description</label>
            <textarea
              rows={2}
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="Core billing and checkout microservice"
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Environment</label>
              <select
                value={formEnv}
                onChange={(e) => setFormEnv(e.target.value as EnvironmentType)}
                className={inputClass}
              >
                <option value="production">Production</option>
                <option value="staging">Staging</option>
                <option value="development">Development</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Platform</label>
              <input
                type="text"
                value={formPlatform}
                onChange={(e) => setFormPlatform(e.target.value)}
                placeholder="Node.js / Express"
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFormOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Saving...' : editingApp ? 'Save Changes' : 'Register & Generate Key'}
            </button>
          </div>
        </form>
      </Modal>

      {/* One-time API key reveal modal */}
      <Modal
        open={Boolean(revealedKey)}
        onClose={() => setRevealedKey(null)}
        title="Copy Your Application API Key"
        subtitle="For security, this full key is shown strictly once. Only its SHA-256 hash is saved in MongoDB."
      >
        {revealedKey && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#0071E3]/25 bg-[#EAF3FF]/80 p-4">
              <p className="text-[11px] font-semibold text-[#0071E3]">
                x-observa-key for {revealedKey.app.name}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 overflow-x-auto rounded-xl border border-[#1D1D1F]/10 bg-white px-3 py-2 font-mono text-xs text-[#1D1D1F]">
                  {revealedKey.key}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(revealedKey.key);
                    setCopiedKey(true);
                    setTimeout(() => setCopiedKey(false), 1800);
                  }}
                  className={secondaryBtnClass}
                >
                  {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const payload = { app: revealedKey.app, key: revealedKey.key };
                  setRevealedKey(null);
                  setTestModal(payload);
                }}
                className={primaryBtnClass}
              >
                <Send className="h-3.5 w-3.5" />
                Send Test Telemetry Now
              </button>
              <button
                type="button"
                onClick={() => setRevealedKey(null)}
                className={secondaryBtnClass}
              >
                I have stored it safely
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(regenTarget)}
        onClose={() => setRegenTarget(null)}
        onConfirm={handleRegenerate}
        title="Regenerate API Key?"
        description={`Regenerating the key for "${regenTarget?.name}" immediately revokes the existing key. Connected services must be updated with the new key.`}
        confirmLabel="Regenerate Key"
        loading={actionBusy}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Application?"
        description={`This permanently removes "${deleteTarget?.name}" along with all associated monitoring events, error groups, alert rules, and incidents.`}
        confirmLabel="Delete Permanently"
        destructive
        loading={actionBusy}
      />

      <TestTelemetryModal
        open={Boolean(testModal)}
        onClose={() => setTestModal(null)}
        defaultApiKey={testModal?.key || ''}
        defaultEnvironment={testModal?.app.environment || 'production'}
        applicationName={testModal?.app.name}
        onSent={loadApps}
      />
    </div>
  );
}
