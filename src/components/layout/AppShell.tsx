import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Command,
  Database,
  Gauge,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Plus,
  Radio,
  ScrollText,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { formatRelativeTime } from '../../lib/api.ts';
import type { AccentTheme, TimeRange } from '../../types/index.ts';
import {
  AmbientAurora,
  APPLE_SPRING,
  BlurIconSwap,
  IndeterminateBar,
  RUBBER_SPRING,
  RubberBandScroll,
  ScrollProgressBar,
} from '../ui/AppleMotion.tsx';
import {
  BrandMark,
  inputClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  SeverityText,
} from '../ui/Primitives.tsx';

/* Organized by Frequency of Use (Hick's Law grouping) */
const PRIMARY_NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true, color: 'text-[#0071E3]' },
  { to: '/live', label: 'Live Tail', icon: Radio, color: 'text-[#FF2D55]' },
  { to: '/status', label: 'Status & SLO', icon: HeartPulse, color: 'text-[#00A8A0]' },
  { to: '/applications', label: 'Applications', icon: Boxes, color: 'text-[#7C5CFA]' },
  { to: '/performance', label: 'API Performance', icon: Gauge, color: 'text-[#0EA76E]' },
  { to: '/errors', label: 'Error Intelligence', icon: AlertTriangle, color: 'text-[#E64980]' },
  { to: '/incidents', label: 'Alerts & Incidents', icon: Activity, color: 'text-[#D97706]' },
];

const THEME_SWATCHES: Array<{ id: AccentTheme; label: string; gradient: string }> = [
  { id: 'aurora', label: 'Aurora', gradient: 'from-[#0071E3] via-[#7C5CFA] to-[#E64980]' },
  { id: 'ocean', label: 'Ocean', gradient: 'from-[#0071E3] via-[#32ADE6] to-[#00C7BE]' },
  { id: 'sunset', label: 'Sunset', gradient: 'from-[#FF2D55] via-[#FF9500] to-[#AF52DE]' },
  { id: 'emerald', label: 'Emerald', gradient: 'from-[#059669] via-[#0EA76E] to-[#00C7BE]' },
];

const SECONDARY_NAV = [
  { to: '/analytics', label: 'Performance Analytics', icon: BarChart3, color: 'text-[#7C5CFA]' },
  { to: '/activity', label: 'Activity Logs', icon: ScrollText, color: 'text-[#0071E3]' },
  { to: '/developer', label: 'Developer Tools', icon: Code2, color: 'text-[#0891B2]' },
  { to: '/settings', label: 'Settings', icon: Settings, color: 'text-[#1D1D1F]' },
];

const ALL_NAV = [...PRIMARY_NAV, ...SECONDARY_NAV];

const TIME_RANGES: Array<{ value: TimeRange; label: string }> = [
  { value: '1h', label: '1h' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    user,
    workspace,
    workspaces,
    health,
    timeRange,
    setTimeRange,
    globalSearch,
    setGlobalSearch,
    notifications,
    unreadCount,
    switchWorkspace,
    createWorkspace,
    logout,
    markNotificationRead,
    markAllNotificationsRead,
    hasRole,
    liveRevision,
    accentTheme,
    setAccentTheme,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [newWsOpen, setNewWsOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsDesc, setNewWsDesc] = useState('');
  const [creatingWs, setCreatingWs] = useState(false);
  const [barBusy, setBarBusy] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();

  // Close mobile drawer and trigger subtle indeterminate bar pulse on route/live update
  useEffect(() => {
    setMobileOpen(false);
    setBarBusy(true);
    const t = window.setTimeout(() => setBarBusy(false), 380);
    return () => window.clearTimeout(t);
  }, [location.pathname, liveRevision]);

  // Global Spotlight / Command Palette shortcut (Cmd+K / Ctrl+K)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setWsMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const paletteMatches = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    const items = ALL_NAV.map((n) => ({
      id: n.to,
      label: n.label,
      hint: 'Jump to page',
      icon: n.icon,
      run: () => {
        navigate(n.to);
        setPaletteOpen(false);
      },
    }));
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q)
    );
  }, [paletteQuery, navigate]);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    setCreatingWs(true);
    try {
      await createWorkspace(newWsName.trim(), newWsDesc.trim());
      setNewWsName('');
      setNewWsDesc('');
      setNewWsOpen(false);
      setWsMenuOpen(false);
    } finally {
      setCreatingWs(false);
    }
  };

  const renderNavGroup = (
    items: typeof PRIMARY_NAV,
    isCollapsed: boolean,
    label?: string
  ) => (
    <div className="space-y-1">
      {!isCollapsed && label && (
        <p className="px-3 pb-1 pt-2 text-[11px] font-medium text-[#6C7288]">{label}</p>
      )}
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            title={isCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              `group relative flex min-h-[40px] items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors ${
                isCollapsed ? 'justify-center px-2' : ''
              } ${item.to === '/' ? '-ml-[2px] mt-[33px]' : ''} ${
                isActive ? 'text-white' : 'text-[#A1A6BC] hover:text-white'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId={isCollapsed ? 'sidebar-active-collapsed' : 'sidebar-active-glass'}
                    transition={APPLE_SPRING}
                    className="absolute inset-0 -z-10 rounded-xl border border-[#1D1D1F]/8 bg-white/95 shadow-[inset_0_1px_0_#FFFFFF,0_6px_18px_rgba(15,23,42,0.08)]"
                  />
                )}
                <Icon
                  className={`h-[17px] w-[17px] shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                    isActive ? item.color : 'text-[#86868B] group-hover:text-[#1D1D1F]'
                  }`}
                />
                {!isCollapsed && (
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                )}
              </>
            )}
          </NavLink>
        );
      })}
    </div>
  );

  const SidebarContent = (isMobile = false) => {
    const isCollapsed = collapsed && !isMobile;
    return (
      <div className="flex h-full flex-col">
        {/* Brand row */}
        <div
          className={`flex h-16 shrink-0 items-center ${isCollapsed ? 'justify-center px-2' : 'justify-between px-4'}`}
        >
          <button
            type="button"
            onClick={() => navigate('/')}
            className="text-left focus:outline-none"
            aria-label="OBSERVA Home"
          >
            <BrandMark compact={isCollapsed} />
          </button>
          {!isMobile && !isCollapsed && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => setCollapsed(true)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/8 bg-white/[0.04] text-[#A1A6BC] transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Collapse sidebar"
            >
              <BlurIconSwap activeKey="open">
                <ChevronLeft className="h-4 w-4" />
              </BlurIconSwap>
            </motion.button>
          )}
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-[#A1A6BC] hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Expand button when collapsed */}
        {isCollapsed && (
          <motion.button
            type="button"
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            onClick={() => setCollapsed(false)}
            className="mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#A1A6BC] transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Expand sidebar"
          >
            <BlurIconSwap activeKey="closed">
              <ChevronRight className="h-4 w-4" />
            </BlurIconSwap>
          </motion.button>
        )}

        {/* Workspace selector */}
        {!isCollapsed && workspace && (
          <div className="relative px-3 pb-3">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => setWsMenuOpen((o) => !o)}
              className="flex w-full items-center justify-between gap-2 rounded-2xl border border-white/12 bg-white/[0.05] px-3.5 py-2.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-colors hover:border-white/20 hover:bg-white/[0.08]"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{workspace.name}</p>
                <p className="truncate text-[11px] text-[#8E94AB]">
                  {workspace.defaultEnvironment} · workspace
                </p>
              </div>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-[#A1A6BC] transition-transform duration-200 ${
                  wsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </motion.button>

            <AnimatePresence>
              {wsMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.97, filter: 'blur(4px)' }}
                  animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, y: 4, scale: 0.97, filter: 'blur(4px)' }}
                  transition={APPLE_SPRING}
                  className="glass-panel absolute left-3 right-3 top-full z-40 -ml-[17px] mr-[15px] -mt-[71px] mb-[1px] rounded-2xl py-1.5 pr-1.5 pl-[8px] shadow-[0_16px_40px_rgba(15,23,42,0.12)]"
                >
                  {workspaces.map((ws) => (
                    <button
                      key={ws._id}
                      type="button"
                      onClick={() => {
                        switchWorkspace(ws._id);
                        setWsMenuOpen(false);
                      }}
                      className={`flex min-h-[36px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                        ws._id === workspace._id
                          ? 'bg-[#0071E3]/10 font-semibold text-[#0071E3]'
                          : 'text-[#6E6E73] hover:bg-[#1D1D1F]/5 hover:text-[#1D1D1F]'
                      }`}
                    >
                      <span className="truncate">{ws.name}</span>
                      {ws._id === workspace._id && (
                        <span className="text-[10px] font-semibold text-[#0071E3]">Active</span>
                      )}
                    </button>
                  ))}
                  {hasRole('admin', 'developer') && (
                    <button
                      type="button"
                      onClick={() => {
                        setWsMenuOpen(false);
                        setNewWsOpen(true);
                      }}
                      className="mt-1 flex min-h-[36px] w-full items-center gap-2 border-t border-white/10 px-3 py-2 text-xs font-medium text-[#C4BAFF] transition-colors hover:bg-white/8"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      New workspace
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Rubber-band scrollable navigation grouped by frequency of use */}
        <RubberBandScroll className="flex-1 px-2.5 py-1">
          <nav aria-label="Main navigation" className="space-y-4 pb-4">
            {renderNavGroup(PRIMARY_NAV, isCollapsed, 'Monitoring')}
            <div className="mx-3 border-t border-white/8" />
            {renderNavGroup(SECONDARY_NAV, isCollapsed, 'Workspace')}
          </nav>
        </RubberBandScroll>

        {/* User profile footer */}
        {user && (
          <div className="shrink-0 border-t border-white/9 p-3">
            {isCollapsed ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.94 }}
                onClick={logout}
                title="Sign out"
                className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-white/8 bg-white/[0.04] text-[#A1A6BC] transition-colors hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </motion.button>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/8 bg-white/[0.03] px-2.5 py-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="btn-solid-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0071E3] via-[#7C5CFA] to-[#E64980] font-display text-xs font-bold text-white shadow-sm">
                    {user.name
                      .split(' ')
                      .map((p) => p[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">{user.name}</p>
                    <p className="truncate text-[11px] capitalize text-[#8E94AB]">{user.role}</p>
                  </div>
                </div>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={logout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8E94AB] transition-colors hover:bg-white/10 hover:text-white"
                >
                  <LogOut className="h-4 w-4" />
                </motion.button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="ambient-obsidian flex min-h-screen w-full text-white">
      <AmbientAurora />

      {/* Desktop Liquid Glass sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 76 : 254 }}
        transition={APPLE_SPRING}
        className="glass-sidebar sticky top-0 hidden h-screen shrink-0 lg:block"
      >
        {SidebarContent(false)}
      </motion.aside>

      {/* Mobile Liquid Glass drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="absolute inset-0 bg-[#1D1D1F]/20 backdrop-blur-md"
            />
            <motion.aside
              initial={{ x: -272 }}
              animate={{ x: 0 }}
              exit={{ x: -272 }}
              transition={APPLE_SPRING}
              className="glass-sidebar relative z-10 h-full w-[264px]"
            >
              {SidebarContent(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Liquid Glass bar */}
        <header className="glass-topbar sticky top-0 z-30 flex h-16 shrink-0 flex-col justify-center">
          <div className="flex items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-[#A1A6BC] hover:text-white lg:hidden"
                aria-label="Open menu"
              >
                <BlurIconSwap activeKey={mobileOpen ? 'open' : 'closed'}>
                  <Menu className="h-5 w-5" />
                </BlurIconSwap>
              </button>

              <div className="relative flex w-full max-w-md items-center">
                <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#6C7288]" />
                <input
                  type="search"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search endpoints, errors, apps, logs..."
                  className="h-10 w-full rounded-full border border-[#1D1D1F]/10 bg-white/80 pl-10 pr-16 text-xs text-[#1D1D1F] placeholder-[#86868B] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_8px_rgba(15,23,42,0.03)] outline-none transition-all focus:border-[#0071E3]/50 focus:bg-white focus:ring-4 focus:ring-[#0071E3]/12"
                />
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="absolute right-2 hidden items-center gap-1 rounded-full border border-[#1D1D1F]/10 bg-white/90 px-2.5 py-1 font-mono text-[10px] font-medium text-[#6E6E73] transition-colors hover:bg-[#1D1D1F]/5 hover:text-[#1D1D1F] sm:inline-flex"
                  title="Open quick switcher (Cmd/Ctrl+K)"
                >
                  <Command className="h-3 w-3" />K
                </button>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
              {/* Shared-element morphing segmented time range control */}
              <div className="hidden items-center gap-0.5 rounded-full border border-[#1D1D1F]/10 bg-white/65 p-1 shadow-sm backdrop-blur-xl sm:flex">
                {TIME_RANGES.map((r) => {
                  const active = timeRange === r.value;
                  return (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => setTimeRange(r.value)}
                      className={`relative rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                        active ? 'btn-solid-primary text-white' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="timerange-active-glass"
                          transition={APPLE_SPRING}
                          className="liquid-btn-primary absolute inset-0 -z-10 rounded-full"
                        />
                      )}
                      {r.label}
                    </button>
                  );
                })}
              </div>

              {/* Liquid Glass Color Theme Switcher */}
              <div className="relative">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.92 }}
                  transition={RUBBER_SPRING}
                  onClick={() => setThemeMenuOpen((o) => !o)}
                  className="liquid-btn liquid-btn-secondary flex h-10 w-10 items-center justify-center rounded-full text-[#1D1D1F]"
                  aria-label="Change color theme"
                  title="Switch Apple Liquid Glass theme"
                >
                  <Palette className="h-4 w-4" />
                </motion.button>
                <AnimatePresence>
                  {themeMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.95, filter: 'blur(4px)' }}
                      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, y: 6, scale: 0.95, filter: 'blur(4px)' }}
                      transition={APPLE_SPRING}
                      className="glass-panel absolute right-0 top-full z-40 mt-2 w-44 rounded-2xl p-2 shadow-[0_18px_48px_rgba(15,23,42,0.14)]"
                    >
                      <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold text-[#86868B]">
                        Glass Palette
                      </p>
                      {THEME_SWATCHES.map((sw) => (
                        <button
                          key={sw.id}
                          type="button"
                          onClick={() => {
                            setAccentTheme(sw.id);
                            setThemeMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                            accentTheme === sw.id
                              ? 'bg-[#1D1D1F]/[0.06] font-semibold text-[#1D1D1F]'
                              : 'text-[#6E6E73] hover:bg-[#1D1D1F]/[0.04] hover:text-[#1D1D1F]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span
                              className={`h-4 w-4 rounded-full bg-gradient-to-br ${sw.gradient} shadow-sm`}
                            />
                            {sw.label}
                          </span>
                          {accentTheme === sw.id && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3]" />
                          )}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Notifications button */}
              <motion.button
                type="button"
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.92 }}
                transition={RUBBER_SPRING}
                onClick={() => setNotifOpen(true)}
                className="liquid-btn liquid-btn-secondary relative flex h-10 w-10 items-center justify-center rounded-full text-[#1D1D1F]"
                aria-label="Open notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <motion.span
                    initial={{ scale: 0.5 }}
                    animate={{ scale: 1 }}
                    transition={RUBBER_SPRING}
                    className="liquid-btn-primary btn-solid-primary absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white shadow-md"
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </motion.span>
                )}
              </motion.button>
            </div>
          </div>

          {/* Scroll-linked multi-hue progress bar + indeterminate loading bar along bottom rim */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0">
            <ScrollProgressBar />
            <IndeterminateBar active={barBusy || health?.database.status === 'connecting'} />
          </div>
        </header>

        {/* Honest database status notice if unavailable */}
        {health && !health.database.ready && (
          <div className="border-b border-amber-400/25 bg-amber-500/10 px-4 py-2.5 backdrop-blur-xl sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 shrink-0 text-amber-300" />
                <span>{health.database.message}</span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/developer')}
                className="font-medium text-amber-200 underline underline-offset-2 hover:text-white"
              >
                Open Developer Tools
              </button>
            </div>
          </div>
        )}

        {/* Main content viewport with smooth mask-style arrival */}
        <main className="mb-[2px] ml-[1px] mr-[0px] mt-[1px] w-full max-w-[1440px] flex-1 rounded-[26px] border-0 px-4 py-6 sm:px-6 lg:px-8">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Spotlight / Command Palette (Cmd/Ctrl+K) */}
      <Modal
        open={paletteOpen}
        onClose={() => {
          setPaletteOpen(false);
          setPaletteQuery('');
        }}
        title="Quick Jump"
        subtitle="Navigate rapidly across OBSERVA using your keyboard."
        maxWidth="max-w-md"
      >
        <input
          autoFocus
          type="search"
          value={paletteQuery}
          onChange={(e) => setPaletteQuery(e.target.value)}
          placeholder="Type a page name..."
          className={inputClass}
        />
        <div className="mt-3 space-y-1">
          {paletteMatches.map((m) => {
            const Icon = m.icon;
            return (
              <motion.button
                key={m.id}
                type="button"
                whileHover={{ x: 2 }}
                onClick={m.run}
                className="flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs text-[#E4E6F0] transition-colors hover:bg-[#8B7CFF]/18 hover:text-white"
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 text-[#C4BAFF]" />
                  <span className="font-medium">{m.label}</span>
                </span>
                <span className="text-[11px] text-[#6C7288]">{m.hint}</span>
              </motion.button>
            );
          })}
          {paletteMatches.length === 0 && (
            <p className="py-6 text-center text-xs text-[#6C7288]">No matching pages.</p>
          )}
        </div>
      </Modal>

      {/* Notification Center Slide-over */}
      <AnimatePresence>
        {notifOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setNotifOpen(false)}
              className="absolute inset-0 bg-[#1D1D1F]/18 backdrop-blur-md"
            />
            <motion.div
              initial={{ x: 400, opacity: 0.85 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 400, opacity: 0.85 }}
              transition={APPLE_SPRING}
              className="glass-sidebar relative z-10 flex h-full w-full max-w-sm flex-col border-l border-[#1D1D1F]/10 shadow-[0_0_60px_rgba(15,23,42,0.14)]"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">Notifications</h2>
                  <p className="text-xs text-[#8E94AB]">
                    {unreadCount} unread in-app alert{unreadCount === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-[#A1A6BC] transition-colors hover:bg-white/10 hover:text-white"
                      title="Mark all read"
                    >
                      <CheckCheck className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-[#A1A6BC] transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <RubberBandScroll className="flex-1 p-4">
                {notifications.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#8E94AB]">
                    No notifications yet. Triggered alert rules and incidents appear here in real time.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {notifications.map((n) => (
                      <motion.button
                        key={n._id}
                        type="button"
                        whileHover={{ scale: 1.01 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          if (!n.read) markNotificationRead(n._id);
                          if (n.relatedType === 'incident') {
                            setNotifOpen(false);
                            navigate('/incidents');
                          }
                        }}
                        className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                          n.read
                            ? 'border-[#1D1D1F]/8 bg-white/70 text-[#6E6E73]'
                            : 'border-[#0071E3]/25 bg-gradient-to-br from-[#EAF3FF] to-[#F3EEFF] text-[#1D1D1F] shadow-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <SeverityText severity={n.severity} />
                          <span className="font-mono text-[11px] tabular-nums text-[#8E94AB]">
                            {formatRelativeTime(n.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs font-semibold">{n.title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-[#A1A6BC]">{n.message}</p>
                      </motion.button>
                    ))}
                  </div>
                )}
              </RubberBandScroll>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Create Workspace modal */}
      <Modal
        open={newWsOpen}
        onClose={() => setNewWsOpen(false)}
        title="Create Workspace"
        subtitle="Isolate applications, alert rules, and monitoring history by team or environment."
      >
        <form onSubmit={handleCreateWorkspace} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#E4E6F0]">Workspace name</label>
            <input
              type="text"
              required
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="Core Platform"
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#E4E6F0]">Description</label>
            <input
              type="text"
              value={newWsDesc}
              onChange={(e) => setNewWsDesc(e.target.value)}
              placeholder="Production APIs and customer services"
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewWsOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={creatingWs} className={primaryBtnClass}>
              {creatingWs ? 'Creating...' : 'Create Workspace'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
