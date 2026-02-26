import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { apiService } from '../services/api';
import { Agent } from '../types';
import Logo from './Logo';

interface LayoutProps {
  children: React.ReactNode;
}

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  highlight?: boolean;
}

/* ─── Icons ─────────────────────────────────────────────────────────────── */

const ActionCenterIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M13 10V3L4 14h7v7l9-11h-7z" />
  </svg>
);

const PerformanceIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
  </svg>
);

const TopAdsIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
  </svg>
);

const AdSetsIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
  </svg>
);

const AgentsIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
  </svg>
);

const UsersIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M17 20h5v-2a4 4 0 00-5-3.87M9 20H4v-2a4 4 0 015-3.87m9-9.13a4 4 0 11-8 0 4 4 0 018 0zm-9 0a4 4 0 11-8 0 4 4 0 018 0z" />
  </svg>
);

const CreativeStudioIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
  </svg>
);

const NotificationsIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
  </svg>
);

const SettingsIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);

const LogoutIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
  </svg>
);

const ChevronIcon = () => (
  <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
  </svg>
);

const SparklesIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
  </svg>
);

/* ─── Nav config ─────────────────────────────────────────────────────────── */

const navItems: NavItem[] = [
  { label: 'Action Center',  path: '/action-center',  icon: <ActionCenterIcon /> },
  { label: 'Performance',    path: '/dashboard',      icon: <PerformanceIcon /> },
  { label: 'Top Ads',        path: '/top-ads',        icon: <TopAdsIcon /> },
  { label: 'Ad Sets',        path: '/ad-sets',        icon: <AdSetsIcon /> },
  { label: 'Agents',         path: '/agents',         icon: <AgentsIcon /> },
  { label: 'Users',          path: '/users',          icon: <UsersIcon /> },
  { label: 'Creative Studio', path: '/creative-studio', icon: <CreativeStudioIcon />, highlight: true },
  { label: 'Notifications',  path: '/notifications',  icon: <NotificationsIcon /> },
];

/* ─── JWT helper ─────────────────────────────────────────────────────────── */

function parseToken(token: string | null): { email: string; role: string } | null {
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return {
      email: payload.email ?? payload.sub ?? '',
      role:  payload.role ?? 'USER',
    };
  } catch {
    return null;
  }
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
}

/* ─── Component ──────────────────────────────────────────────────────────── */

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const navigate  = useNavigate();
  const location  = useLocation();

  const user = useMemo(
    () => parseToken(localStorage.getItem('access_token')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [localStorage.getItem('access_token')]
  );

  // Fetch agents for workspace selector
  useEffect(() => {
    const fetchAgents = async () => {
      try {
        const res = await apiService.getAgents();
        const list = Array.isArray(res.data) ? res.data : [];
        setAgents(list);
        if (list.length > 0) setSelectedAgent(list[0]);
      } catch {
        // silently fail
      }
    };
    fetchAgents();
  }, []);

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(path + '/');

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    navigate('/login');
  };

  /* ── Workspace selector ── */
  const renderWorkspaceSelector = () => (
    <div className="relative px-3 mb-2">
      <button
        onClick={() => setWsDropdownOpen(!wsDropdownOpen)}
        className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg border border-gray-200 hover:border-gray-300 transition-colors"
      >
        <div className="flex flex-col items-start min-w-0">
          <span className="text-[11px] text-[#606060] leading-tight">Workspace</span>
          <span className="text-sm font-semibold text-[#202224] truncate max-w-[140px]">
            {selectedAgent?.name || 'My Workspace Name'}
          </span>
        </div>
        <ChevronIcon />
      </button>

      {wsDropdownOpen && agents.length > 0 && (
        <div className="absolute left-3 right-3 top-full mt-1 z-50 bg-white rounded-lg border border-gray-200 shadow-lg py-1 max-h-48 overflow-y-auto">
          {agents.map((agent) => (
            <button
              key={agent.id}
              onClick={() => {
                setSelectedAgent(agent);
                setWsDropdownOpen(false);
              }}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 transition-colors ${
                selectedAgent?.id === agent.id ? 'bg-brand-light' : ''
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${
                agent.status === 'ONLINE' ? 'bg-green-500' : 'bg-gray-300'
              }`} />
              <span className="truncate text-[#202224]">{agent.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  /* ── Sidebar nav items ── */
  const renderNav = (onNavigate?: () => void) =>
    navItems.map((item) => {
      const active = isActive(item.path);
      return (
        <button
          key={item.path}
          onClick={() => { navigate(item.path); onNavigate?.(); setWsDropdownOpen(false); }}
          className={[
            'w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm transition-colors',
            active
              ? 'bg-brand text-white font-semibold'
              : 'text-[#202224] font-semibold hover:bg-brand-light',
          ].join(' ')}
        >
          {item.icon}
          {item.label}
        </button>
      );
    });

  /* ── AI Assistant button ── */
  const renderAIButton = () => (
    <div className="px-3 mb-2">
      <button className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-gradient-to-r from-[#2299e8] to-[#8a2de7] hover:opacity-90 transition-all shadow-sm cursor-pointer">
        <SparklesIcon />
        AI Assistant
      </button>
    </div>
  );

  /* ── Bottom actions ── */
  const renderBottom = (onNavigate?: () => void) => (
    <>
      <div className="flex items-center gap-2 px-4 py-2 mb-1">
        <span className="text-xs text-gray-500">Light Mode</span>
      </div>
      <button
        onClick={() => { navigate('/settings'); onNavigate?.(); }}
        className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-[#202224] hover:bg-brand-light transition-colors"
      >
        <SettingsIcon />
        Settings
      </button>
      <button
        onClick={handleLogout}
        className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-[#202224] hover:bg-brand-light transition-colors"
      >
        <LogoutIcon />
        Logout
      </button>
    </>
  );

  /* ── Sidebar shell ── */
  const sidebarShell = (onNavigate?: () => void) => (
    <div className="flex flex-col h-full bg-white border-r border-[#e0e0e0] shadow-[2px_0_8px_rgba(0,0,0,0.04)]">
      {/* Logo */}
      <div className="px-5 py-5 shrink-0">
        <Logo />
      </div>

      {/* Workspace selector */}
      {renderWorkspaceSelector()}

      {/* Primary nav */}
      <nav className="flex-1 px-3 space-y-0.5 overflow-y-auto py-1">
        {renderNav(onNavigate)}
      </nav>

      {/* AI Assistant */}
      {renderAIButton()}

      {/* Bottom actions */}
      <div className="px-3 pb-5 pt-3 border-t border-gray-100 shrink-0 space-y-0.5">
        {renderBottom(onNavigate)}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-[#f5f6fa]">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col w-[220px] shrink-0">
        {sidebarShell()}
      </aside>

      {/* Mobile sidebar overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute left-0 top-0 bottom-0 w-[220px] z-50">
            {sidebarShell(() => setMobileOpen(false))}
          </div>
        </div>
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <header className="bg-white border-b border-[#e0e0e0] shadow-[0_2px_8px_rgba(0,0,0,0.04)] px-[16px] md:px-[32px] lg:px-[53px] h-[60px] flex items-center justify-between shrink-0">
          {/* Left: mobile menu + analytics badge */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 -ml-2 rounded-lg hover:bg-gray-100 transition-colors"
              aria-label="Open menu"
            >
              <svg className="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <span className="hidden md:inline-flex items-center px-3 py-1 bg-[#e9f4fb] text-brand rounded-full text-xs font-medium">
              Analysis
            </span>
          </div>

          {/* Right: AI button + divider + user */}
          <div className="flex items-center gap-4">
            <button className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-gradient-to-r from-[#2299e8] to-[#8a2de7] hover:opacity-90 transition-all cursor-pointer">
              <SparklesIcon />
              Activate AI Assistant
            </button>

            <div className="hidden sm:block w-px h-8 bg-gray-200" />

            <div className="flex items-center gap-3 bg-[#f5f6fa] border border-[#e0e0e0] rounded-lg px-3 py-1.5">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-white text-sm font-semibold shrink-0">
                {user ? user.email.charAt(0).toUpperCase() : 'A'}
              </div>
              {user && (
                <div className="hidden sm:flex flex-col leading-tight">
                  <span className="text-sm font-semibold text-[#202224] truncate max-w-[140px]">
                    {user.email}
                  </span>
                  <span className="text-xs text-[#606060]">{capitalize(user.role)}</span>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-[16px] md:p-[24px] lg:p-[32px]">
          {children}
        </main>
      </div>
    </div>
  );
};

export default Layout;
