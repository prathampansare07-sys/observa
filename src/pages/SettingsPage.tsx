import React, { useCallback, useEffect, useState } from 'react';
import { Palette, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractApiError } from '../lib/api.ts';
import type {
  AccentTheme,
  EnvironmentType,
  SeverityLevel,
  TimeRange,
  User,
  UserRole,
  Workspace,
} from '../types/index.ts';
import { inputClass, PageHeader, primaryBtnClass } from '../components/ui/Primitives.tsx';
import { ScrollReveal } from '../components/ui/AppleMotion.tsx';

const PALETTES: Array<{ id: AccentTheme; name: string; desc: string; gradient: string }> = [
  {
    id: 'aurora',
    name: 'Aurora',
    desc: 'Blue, Violet & Rose Apple Intelligence glow',
    gradient: 'from-[#0071E3] via-[#7C5CFA] to-[#E64980]',
  },
  {
    id: 'ocean',
    name: 'Ocean',
    desc: 'Crisp Cerulean, Sky & Teal refraction',
    gradient: 'from-[#0071E3] via-[#32ADE6] to-[#00C7BE]',
  },
  {
    id: 'sunset',
    name: 'Sunset',
    desc: 'Vibrant Coral, Amber & Purple studio glass',
    gradient: 'from-[#FF2D55] via-[#FF9500] to-[#AF52DE]',
  },
  {
    id: 'emerald',
    name: 'Emerald',
    desc: 'Botanical Emerald, Mint & Teal calm',
    gradient: 'from-[#059669] via-[#0EA76E] to-[#00C7BE]',
  },
];

export function SettingsPage() {
  const {
    user,
    workspace,
    updateUserState,
    updateWorkspaceState,
    hasRole,
    accentTheme,
    setAccentTheme,
  } = useApp();
  const { pushToast } = useToast();

  // Profile state
  const [name, setName] = useState(user?.name || '');
  const [title, setTitle] = useState(user?.title || '');
  const [defaultRange, setDefaultRange] = useState<TimeRange>(
    user?.preferences?.defaultTimeRange || '24h'
  );
  const [inAppAlerts, setInAppAlerts] = useState(user?.preferences?.inAppAlerts ?? true);
  const [incidentToasts, setIncidentToasts] = useState(user?.preferences?.incidentToasts ?? true);
  const [minSeverity, setMinSeverity] = useState<SeverityLevel>(
    user?.preferences?.minAlertSeverity || 'medium'
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  // Workspace state
  const [wsName, setWsName] = useState(workspace?.name || '');
  const [wsDesc, setWsDesc] = useState(workspace?.description || '');
  const [wsEnv, setWsEnv] = useState<EnvironmentType>(
    workspace?.defaultEnvironment || 'production'
  );
  const [wsRetention, setWsRetention] = useState(String(workspace?.retentionDays || 30));
  const [savingWs, setSavingWs] = useState(false);

  // Members state
  const [members, setMembers] = useState<User[]>([]);

  const isAdmin = hasRole('admin');

  const loadMembers = useCallback(async () => {
    try {
      const res = await api.get<{ members: User[] }>('/auth/members');
      setMembers(res.data.members);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadMembers();
  }, [loadMembers, workspace?._id]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await api.patch<{ user: User }>('/auth/profile', {
        name: name.trim(),
        title: title.trim(),
        preferences: {
          defaultTimeRange: defaultRange,
          inAppAlerts,
          incidentToasts,
          minAlertSeverity: minSeverity,
        },
      });
      updateUserState(res.data.user);
      pushToast('Profile saved', 'Your preferences have been updated.', 'success');
    } catch (err) {
      pushToast('Save failed', extractApiError(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      pushToast('Weak password', 'New password must be at least 8 characters.', 'warning');
      return;
    }
    setSavingPwd(true);
    try {
      await api.patch('/auth/password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      pushToast('Password updated', 'Your credentials are now changed.', 'success');
    } catch (err) {
      pushToast('Update failed', extractApiError(err), 'error');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWs(true);
    try {
      const res = await api.patch<{ workspace: Workspace }>('/auth/workspaces/current', {
        name: wsName.trim(),
        description: wsDesc.trim(),
        defaultEnvironment: wsEnv,
        retentionDays: Number(wsRetention),
      });
      updateWorkspaceState(res.data.workspace);
      pushToast('Workspace updated', 'Settings persisted to MongoDB.', 'success');
    } catch (err) {
      pushToast('Update failed', extractApiError(err), 'error');
    } finally {
      setSavingWs(false);
    }
  };

  const handleRoleUpdate = async (memberId: string, role: UserRole) => {
    try {
      await api.patch(`/auth/members/${memberId}/role`, { role });
      pushToast('Role updated', `Assigned ${role} permissions.`, 'success');
      loadMembers();
    } catch (err) {
      pushToast('Role update failed', extractApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your profile, Liquid Glass color palette, notification preferences, security credentials, workspace defaults, and team RBAC roles."
      />

      {/* Interactive Apple Liquid Glass Palette Selector */}
      <ScrollReveal>
        <section className="glass-panel rounded-[26px] p-6">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[#0071E3]" />
            <h2 className="font-display text-base font-bold text-[#1D1D1F]">
              Appearance &amp; Liquid Glass Palette
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#6E6E73]">
            Customize ambient aurora glows, primary glass buttons, and scroll highlights across OBSERVA.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PALETTES.map((p) => {
              const active = accentTheme === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setAccentTheme(p.id);
                    pushToast('Theme updated', `Switched to ${p.name} Liquid Glass.`, 'success');
                  }}
                  className={`liquid-btn rounded-2xl border p-4 text-left transition-all active:scale-[0.97] ${
                    active
                      ? 'border-[#0071E3]/40 bg-white shadow-md ring-2 ring-[#0071E3]/20'
                      : 'border-[#1D1D1F]/8 bg-white/65 hover:bg-white'
                  }`}
                >
                  <div
                    className={`h-10 w-full rounded-xl bg-gradient-to-r ${p.gradient} shadow-inner`}
                  />
                  <div className="mt-3 flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-[#1D1D1F]">{p.name}</span>
                    {active && (
                      <span className="rounded-full bg-[#0071E3]/10 px-2 py-0.5 text-[10px] font-bold text-[#0071E3]">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[#6E6E73]">{p.desc}</p>
                </button>
              );
            })}
          </div>
        </section>
      </ScrollReveal>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Profile & preferences */}
        <section className="glass-panel rounded-xl p-6">
          <h2 className="font-display text-sm font-semibold text-white">Profile &amp; Preferences</h2>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs text-[#D6D8E2]">Full name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#D6D8E2]">Role title</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs text-[#D6D8E2]">Default time range</label>
                <select
                  value={defaultRange}
                  onChange={(e) => setDefaultRange(e.target.value as TimeRange)}
                  className={inputClass}
                >
                  <option value="1h">1 hour</option>
                  <option value="24h">24 hours</option>
                  <option value="7d">7 days</option>
                  <option value="30d">30 days</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-[#D6D8E2]">Min alert severity</label>
                <select
                  value={minSeverity}
                  onChange={(e) => setMinSeverity(e.target.value as SeverityLevel)}
                  className={inputClass}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
            </div>
            <div className="space-y-2.5 pt-1 text-xs text-[#D6D8E2]">
              <label className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={inAppAlerts}
                  onChange={(e) => setInAppAlerts(e.target.checked)}
                  className="accent-[#8B7CFF]"
                />
                Enable in-app alert notifications
              </label>
              <label className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={incidentToasts}
                  onChange={(e) => setIncidentToasts(e.target.checked)}
                  className="accent-[#8B7CFF]"
                />
                Show live Socket.IO incident toast notifications
              </label>
            </div>
            <button type="submit" disabled={savingProfile} className={primaryBtnClass}>
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </section>

        {/* Security / Password */}
        <section className="glass-panel rounded-xl p-6">
          <h2 className="font-display text-sm font-semibold text-white">Security &amp; Password</h2>
          <p className="mt-1 text-xs text-[#65697A]">
            Passwords are hashed with bcrypt before persistence. Signed in as {user?.email}.
          </p>
          <form onSubmit={handlePasswordChange} className="mt-4 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs text-[#D6D8E2]">Current password</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#D6D8E2]">New password</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className={inputClass}
              />
            </div>
            <button type="submit" disabled={savingPwd} className={primaryBtnClass}>
              {savingPwd ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </section>

        {/* Workspace Settings */}
        <section className="glass-panel rounded-xl p-6">
          <h2 className="font-display text-sm font-semibold text-white">Workspace Configuration</h2>
          <p className="mt-1 text-xs text-[#65697A]">
            {isAdmin
              ? 'Manage workspace defaults and retention period.'
              : 'Read-only view. Administrator permissions are required to update workspace settings.'}
          </p>
          <form onSubmit={handleSaveWorkspace} className="mt-4 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs text-[#D6D8E2]">Workspace name</label>
              <input
                value={wsName}
                disabled={!isAdmin}
                onChange={(e) => setWsName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#D6D8E2]">Description</label>
              <input
                value={wsDesc}
                disabled={!isAdmin}
                onChange={(e) => setWsDesc(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs text-[#D6D8E2]">Default environment</label>
                <select
                  value={wsEnv}
                  disabled={!isAdmin}
                  onChange={(e) => setWsEnv(e.target.value as EnvironmentType)}
                  className={inputClass}
                >
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="development">Development</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-[#D6D8E2]">Retention (days)</label>
                <input
                  type="number"
                  min={7}
                  max={365}
                  disabled={!isAdmin}
                  value={wsRetention}
                  onChange={(e) => setWsRetention(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            {isAdmin && (
              <button type="submit" disabled={savingWs} className={primaryBtnClass}>
                {savingWs ? 'Saving...' : 'Save Workspace'}
              </button>
            )}
          </form>
        </section>

        {/* RBAC Members */}
        <section className="glass-panel rounded-xl p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#B4A9FF]" />
            <h2 className="font-display text-sm font-semibold text-white">Team Members &amp; Roles</h2>
          </div>
          <p className="mt-1 text-xs text-[#65697A]">
            Roles enforce server-side access control across apps, keys, alerts, and incidents.
          </p>
          <div className="mt-4 divide-y divide-white/[0.06]">
            {members.map((m) => (
              <div key={m._id} className="flex items-center justify-between gap-3 py-3 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium text-white">{m.name}</p>
                  <p className="truncate text-[#65697A]">{m.email}</p>
                </div>
                {isAdmin && m._id !== user?._id ? (
                  <select
                    value={m.role}
                    onChange={(e) => handleRoleUpdate(m._id, e.target.value as UserRole)}
                    className="rounded-xl border border-[#1D1D1F]/12 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1D1D1F] shadow-sm outline-none focus:border-[#0071E3]"
                  >
                    <option value="admin">Admin</option>
                    <option value="developer">Developer</option>
                    <option value="support">Support Agent</option>
                    <option value="viewer">Viewer</option>
                  </select>
                ) : (
                  <span className="capitalize text-[#9295A5]">{m.role}</span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
