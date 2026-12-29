import React, { useCallback, useEffect, useState } from 'react';
import { Activity, BellRing, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, appNameOf, extractApiError, formatDateTime } from '../lib/api.ts';
import type {
  AlertCondition,
  AlertRule,
  Application,
  IncidentItem,
  IncidentStatus,
  SeverityLevel,
} from '../types/index.ts';
import {
  ConfirmDialog,
  EmptyState,
  ExportButton,
  inputClass,
  Modal,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  SeverityText,
  SkeletonRows,
} from '../components/ui/Primitives.tsx';

const CONDITION_LABELS: Record<AlertCondition, string> = {
  error_rate: 'Error rate exceeds (%)',
  avg_latency: 'Average response time exceeds (ms)',
  server_error_burst: '5xx server error count reaches',
  downtime: 'Availability failure rate reaches (%)',
};

export function IncidentsPage() {
  const { hasRole, liveRevision } = useApp();
  const { pushToast } = useToast();
  const [tab, setTab] = useState<'incidents' | 'rules'>('incidents');
  const [apps, setApps] = useState<Application[]>([]);
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [loading, setLoading] = useState(true);

  // Create rule modal
  const [ruleOpen, setRuleOpen] = useState(false);
  const [ruleAppId, setRuleAppId] = useState('');
  const [ruleName, setRuleName] = useState('');
  const [ruleCondition, setRuleCondition] = useState<AlertCondition>('error_rate');
  const [ruleThreshold, setRuleThreshold] = useState('5');
  const [ruleWindow, setRuleWindow] = useState('5');
  const [ruleSeverity, setRuleSeverity] = useState<SeverityLevel>('high');
  const [savingRule, setSavingRule] = useState(false);

  // Create manual incident modal
  const [incOpen, setIncOpen] = useState(false);
  const [incAppId, setIncAppId] = useState('');
  const [incTitle, setIncTitle] = useState('');
  const [incDesc, setIncDesc] = useState('');
  const [incSeverity, setIncSeverity] = useState<SeverityLevel>('high');
  const [savingInc, setSavingInc] = useState(false);

  const [deleteRuleTarget, setDeleteRuleTarget] = useState<AlertRule | null>(null);

  const canManageRules = hasRole('admin', 'developer');
  const canResolveIncidents = hasRole('admin', 'developer', 'support');

  const loadData = useCallback(async () => {
    try {
      const [appsRes, incRes, rulesRes] = await Promise.all([
        api.get<{ applications: Application[] }>('/apps'),
        api.get<{ incidents: IncidentItem[] }>('/incidents'),
        api.get<{ alerts: AlertRule[] }>('/alerts'),
      ]);
      setApps(appsRes.data.applications);
      setIncidents(incRes.data.incidents);
      setRules(rulesRes.data.alerts);
      if (!ruleAppId && appsRes.data.applications[0]) {
        setRuleAppId(appsRes.data.applications[0]._id);
        setIncAppId(appsRes.data.applications[0]._id);
      }
    } catch (err) {
      pushToast('Failed to load incidents', extractApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast, ruleAppId]);

  useEffect(() => {
    loadData();
  }, [loadData, liveRevision]);

  const handleUpdateIncident = async (id: string, status: IncidentStatus) => {
    try {
      await api.patch(`/incidents/${id}`, { status });
      pushToast('Incident updated', `Status changed to ${status}.`, 'success');
      loadData();
    } catch (err) {
      pushToast('Update failed', extractApiError(err), 'error');
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleAppId || !ruleName.trim()) return;
    setSavingRule(true);
    try {
      await api.post('/alerts', {
        applicationId: ruleAppId,
        name: ruleName.trim(),
        condition: ruleCondition,
        threshold: Number(ruleThreshold),
        evaluationPeriodMinutes: Number(ruleWindow),
        severity: ruleSeverity,
        enabled: true,
      });
      setRuleOpen(false);
      setRuleName('');
      pushToast('Alert rule created', 'Evaluates automatically on ingested telemetry.', 'success');
      loadData();
    } catch (err) {
      pushToast('Create failed', extractApiError(err), 'error');
    } finally {
      setSavingRule(false);
    }
  };

  const handleToggleRule = async (rule: AlertRule) => {
    try {
      await api.put(`/alerts/${rule._id}`, { enabled: !rule.enabled });
      pushToast(rule.enabled ? 'Rule paused' : 'Rule enabled', rule.name, 'info');
      loadData();
    } catch (err) {
      pushToast('Update failed', extractApiError(err), 'error');
    }
  };

  const handleDeleteRule = async () => {
    if (!deleteRuleTarget) return;
    try {
      await api.delete(`/alerts/${deleteRuleTarget._id}`);
      setDeleteRuleTarget(null);
      pushToast('Rule deleted', undefined, 'info');
      loadData();
    } catch (err) {
      pushToast('Delete failed', extractApiError(err), 'error');
    }
  };

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incAppId || !incTitle.trim()) return;
    setSavingInc(true);
    try {
      await api.post('/incidents', {
        applicationId: incAppId,
        title: incTitle.trim(),
        description: incDesc.trim(),
        severity: incSeverity,
      });
      setIncOpen(false);
      setIncTitle('');
      setIncDesc('');
      pushToast('Incident opened', 'In-app notification sent to workspace.', 'success');
      loadData();
    } catch (err) {
      pushToast('Create failed', extractApiError(err), 'error');
    } finally {
      setSavingInc(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Alerts & Incidents"
        description="Threshold-based alert rules automatically generate deduplicated incidents and real-time in-app notifications when breached."
        actions={
          <>
            <ExportButton type="incidents" format="csv" label="Export CSV" />
            {canResolveIncidents && apps.length > 0 && (
              <button type="button" onClick={() => setIncOpen(true)} className={secondaryBtnClass}>
                <Plus className="h-3.5 w-3.5" />
                Log Incident
              </button>
            )}
            {canManageRules && apps.length > 0 && (
              <button type="button" onClick={() => setRuleOpen(true)} className={primaryBtnClass}>
                <BellRing className="h-3.5 w-3.5" />
                New Alert Rule
              </button>
            )}
          </>
        }
      />

      <div className="flex items-center gap-1 rounded-full border border-[#1D1D1F]/10 bg-white/70 p-1 shadow-sm backdrop-blur-xl sm:w-fit">
        <button
          type="button"
          onClick={() => setTab('incidents')}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
            tab === 'incidents'
              ? 'liquid-btn liquid-btn-primary btn-solid-primary text-white'
              : 'text-[#6E6E73] hover:text-[#1D1D1F]'
          }`}
        >
          Incidents ({incidents.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('rules')}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
            tab === 'rules'
              ? 'liquid-btn liquid-btn-primary btn-solid-primary text-white'
              : 'text-[#6E6E73] hover:text-[#1D1D1F]'
          }`}
        >
          Alert Rules ({rules.length})
        </button>
      </div>

      {loading ? (
        <SkeletonRows count={5} />
      ) : tab === 'incidents' ? (
        incidents.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No incidents recorded"
            description="When configured alert thresholds are breached by live telemetry, deduplicated incidents appear here automatically."
          />
        ) : (
          <div className="glass-panel divide-y divide-white/[0.06] rounded-xl">
            {incidents.map((inc) => (
              <div
                key={inc._id}
                className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <SeverityText severity={inc.severity} />
                    <span className="text-xs text-[#65697A]">·</span>
                    <span className="text-xs capitalize text-[#D6D8E2]">{inc.status}</span>
                    <span className="text-xs text-[#65697A]">·</span>
                    <span className="font-mono text-[11px] tabular-nums text-[#65697A]">
                      {formatDateTime(inc.startedAt)}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-semibold text-white">{inc.title}</h3>
                  <p className="mt-0.5 text-xs text-[#9295A5]">
                    {appNameOf(inc.applicationId)}
                    {inc.description ? ` — ${inc.description}` : ''}
                  </p>
                </div>

                {canResolveIncidents && (
                  <div className="flex shrink-0 items-center gap-2">
                    {inc.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateIncident(inc._id, 'acknowledged')}
                        className={secondaryBtnClass}
                      >
                        Acknowledge
                      </button>
                    )}
                    {inc.status !== 'resolved' ? (
                      <button
                        type="button"
                        onClick={() => handleUpdateIncident(inc._id, 'resolved')}
                        className={primaryBtnClass}
                      >
                        Resolve
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUpdateIncident(inc._id, 'open')}
                        className={secondaryBtnClass}
                      >
                        Reopen
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      ) : rules.length === 0 ? (
        <EmptyState
          icon={BellRing}
          title="No alert rules configured"
          description="Create threshold rules (such as error rate > 5% or avg latency > 1000 ms) to monitor applications continuously."
          action={
            canManageRules && apps.length > 0 ? (
              <button type="button" onClick={() => setRuleOpen(true)} className={primaryBtnClass}>
                <Plus className="h-3.5 w-3.5" />
                Create First Alert Rule
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="glass-panel divide-y divide-white/[0.06] rounded-xl">
          {rules.map((rule) => (
            <div
              key={rule._id}
              className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <SeverityText severity={rule.severity} />
                  <span className="text-[#65697A]">·</span>
                  <span className="text-[#D6D8E2]">{rule.enabled ? 'Enabled' : 'Disabled'}</span>
                  <span className="text-[#65697A]">·</span>
                  <span className="text-[#65697A]">{appNameOf(rule.applicationId)}</span>
                </div>
                <h3 className="mt-1.5 text-sm font-semibold text-white">{rule.name}</h3>
                <p className="mt-0.5 font-mono text-xs text-[#9295A5]">
                  {CONDITION_LABELS[rule.condition]} {rule.threshold} · window:{' '}
                  {rule.evaluationPeriodMinutes} min
                </p>
              </div>
              {canManageRules && (
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleRule(rule)}
                    className={secondaryBtnClass}
                  >
                    {rule.enabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteRuleTarget(rule)}
                    className="rounded-lg p-2 text-[#9295A5] hover:bg-red-500/10 hover:text-red-400"
                    title="Delete rule"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Alert Rule modal */}
      <Modal
        open={ruleOpen}
        onClose={() => setRuleOpen(false)}
        title="New Alert Rule"
        subtitle="Automatically creates an incident and in-app notification when triggered."
      >
        <form onSubmit={handleCreateRule} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Rule name</label>
            <input
              type="text"
              required
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="High Checkout Error Rate"
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Application</label>
            <select
              value={ruleAppId}
              onChange={(e) => setRuleAppId(e.target.value)}
              className={inputClass}
            >
              {apps.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.name} ({a.environment})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Condition</label>
            <select
              value={ruleCondition}
              onChange={(e) => setRuleCondition(e.target.value as AlertCondition)}
              className={inputClass}
            >
              {Object.entries(CONDITION_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Threshold</label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={ruleThreshold}
                onChange={(e) => setRuleThreshold(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Window (min)</label>
              <input
                type="number"
                required
                min="1"
                max="1440"
                value={ruleWindow}
                onChange={(e) => setRuleWindow(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Severity</label>
              <select
                value={ruleSeverity}
                onChange={(e) => setRuleSeverity(e.target.value as SeverityLevel)}
                className={inputClass}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRuleOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={savingRule} className={primaryBtnClass}>
              {savingRule ? 'Saving...' : 'Create Alert Rule'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Manual Incident modal */}
      <Modal
        open={incOpen}
        onClose={() => setIncOpen(false)}
        title="Log Incident"
        subtitle="Open an incident manually to coordinate response across your workspace."
      >
        <form onSubmit={handleCreateIncident} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Application</label>
            <select
              value={incAppId}
              onChange={(e) => setIncAppId(e.target.value)}
              className={inputClass}
            >
              {apps.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Incident title</label>
            <input
              type="text"
              required
              value={incTitle}
              onChange={(e) => setIncTitle(e.target.value)}
              placeholder="Elevated gateway timeouts in EU region"
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Description</label>
            <textarea
              rows={3}
              value={incDesc}
              onChange={(e) => setIncDesc(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Severity</label>
            <select
              value={incSeverity}
              onChange={(e) => setIncSeverity(e.target.value as SeverityLevel)}
              className={inputClass}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setIncOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={savingInc} className={primaryBtnClass}>
              {savingInc ? 'Opening...' : 'Create Incident'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteRuleTarget)}
        onClose={() => setDeleteRuleTarget(null)}
        onConfirm={handleDeleteRule}
        title="Delete Alert Rule?"
        description={`Remove "${deleteRuleTarget?.name}"? Existing incidents will remain in history.`}
        confirmLabel="Delete Rule"
        destructive
      />
    </div>
  );
}
