import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { apiService } from '../services/api';
import { Agent } from '../types';

interface LayoutProps {
  children: React.ReactNode;
}

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
}

/* ─── Icons ─────────────────────────────────────────────────────────────── */

const ActionCenterIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M13 10V3L4 14h7v7l9-11h-7z" />
  </svg>
);

const TopCreativesIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M12 21a9 9 0 010-18c4.97 0 9 4.03 9 9a4.5 4.5 0 01-4.5 4.5H15a1.5 1.5 0 00-1.5 1.5c0 .83.67 1.5 1.5 1.5" />
    <circle cx="7.5" cy="11.5" r="1.5" fill="currentColor" />
    <circle cx="12" cy="8" r="1.5" fill="currentColor" />
    <circle cx="16.5" cy="11.5" r="1.5" fill="currentColor" />
  </svg>
);

const TopAdsIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
  </svg>
);

const AdSetsIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M2 6a2 2 0 012-2h5l2 2h9a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M8 14h8M8 11h4" />
  </svg>
);

const AgentsIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M9 3.5V2m6 1.5V2M5.5 8h13A1.5 1.5 0 0120 9.5v5a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 14.5v-5A1.5 1.5 0 015.5 8z" />
    <circle cx="9" cy="12" r="1" fill="currentColor" />
    <circle cx="15" cy="12" r="1" fill="currentColor" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M8 16v2a2 2 0 002 2h4a2 2 0 002-2v-2" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M12 2v1.5M2 11h2M20 11h2" />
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
      d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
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

const SunIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
  </svg>
);

const SparklesIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
      d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
  </svg>
);

const ChevronIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
  </svg>
);

/* ─── Nav config ─────────────────────────────────────────────────────────── */

const navItems: NavItem[] = [
  { label: 'Action Center',   path: '/action-center',   icon: <ActionCenterIcon /> },
  { label: 'Top Creatives',   path: '/top-creatives',   icon: <TopCreativesIcon /> },
  { label: 'Top Ads',         path: '/top-ads',         icon: <TopAdsIcon /> },
  { label: 'Ad Sets',         path: '/ad-sets',         icon: <AdSetsIcon /> },
  { label: 'Agents',          path: '/agents',          icon: <AgentsIcon /> },
  { label: 'Users',           path: '/users',           icon: <UsersIcon /> },
  { label: 'Creative Studio', path: '/creative-studio', icon: <CreativeStudioIcon /> },
  { label: 'Notifications',   path: '/notifications',   icon: <NotificationsIcon /> },
];

/* ─── Page title map ────────────────────────────────────────────────────── */

const pageTitles: Record<string, string> = {
  '/action-center': 'Action Center',
  '/top-creatives': 'Top Creatives',
  '/top-ads': 'Top Ads',
  '/ad-sets': 'Ad Sets',
  '/agents': 'Agents',
  '/users': 'Users',
  '/creative-studio': 'Creative Studio',
  '/notifications': 'Notifications',
  '/dashboard': 'Dashboard',
  '/settings': 'Settings',
};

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

function getInitials(email: string): string {
  const parts = email.split('@')[0].split(/[._-]/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return email.substring(0, 2).toUpperCase();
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

  const currentTitle = pageTitles[location.pathname] ||
    Object.entries(pageTitles).find(([path]) => location.pathname.startsWith(path))?.[1] ||
    'Dashboard';

  /* ── Workspace selector ── */
  const renderWorkspaceSelector = () => (
    <div className="relative px-5 pb-5 border-b border-white/[0.08] mb-2">
      <button
        onClick={() => setWsDropdownOpen(!wsDropdownOpen)}
        className="w-full flex items-center justify-between"
      >
        <div className="flex flex-col items-start min-w-0">
          <span className="text-[10px] uppercase tracking-[0.1em] text-white/[0.35] leading-tight">Workspace</span>
          <span className="text-[13px] font-medium text-white/80 truncate max-w-[140px]">
            {selectedAgent?.name || 'My Workspace'}
          </span>
        </div>
        <ChevronIcon />
      </button>

      {wsDropdownOpen && agents.length > 0 && (
        <div className="absolute left-3 right-3 top-full mt-1 z-50 bg-[#2a2a28] rounded-lg border border-white/10 shadow-lg py-1 max-h-48 overflow-y-auto">
          {agents.map((agent) => (
            <button
              key={agent.id}
              onClick={() => {
                setSelectedAgent(agent);
                setWsDropdownOpen(false);
              }}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-white/70 hover:bg-white/10 transition-colors ${
                selectedAgent?.id === agent.id ? 'bg-white/10 text-white' : ''
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${
                agent.status === 'ONLINE' ? 'bg-green-500' : 'bg-gray-500'
              }`} />
              <span className="truncate">{agent.name}</span>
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
            'w-full flex items-center gap-[10px] px-[10px] py-[9px] rounded-lg text-[13.5px] transition-all mb-[2px]',
            active
              ? 'bg-white/10 text-white font-medium'
              : 'text-white/50 hover:text-white/[0.85] hover:bg-white/[0.06]',
          ].join(' ')}
        >
          {item.icon}
          {item.label}
          {active && <span className="w-1.5 h-1.5 rounded-full bg-accent ml-auto" />}
        </button>
      );
    });

  /* ── Sidebar shell ── */
  const sidebarShell = (onNavigate?: () => void) => (
    <div className="flex flex-col h-full bg-[#1A1A18]">
      {/* Logo */}
      <div className="px-5 pt-6 pb-7">
        <span className="font-display font-extrabold text-lg text-white tracking-[0.06em]">ACES</span>
      </div>

      {/* Workspace selector */}
      {renderWorkspaceSelector()}

      {/* Primary nav */}
      <nav className="flex-1 px-3 py-1 overflow-y-auto">
        {renderNav(onNavigate)}
      </nav>

      {/* Footer */}
      <div className="px-3 pb-4 pt-4 border-t border-white/[0.08] shrink-0">
        {/* AI Assistant button */}
        <button className="w-full flex items-center gap-2 px-3 py-[10px] rounded-lg text-[13px] font-medium text-white bg-accent hover:opacity-90 transition-opacity mb-3">
          <SparklesIcon />
          AI Assistant
        </button>

        {/* Bottom nav */}
        <div className="flex flex-col gap-[2px]">
          <button className="w-full flex items-center gap-[10px] px-[10px] py-[9px] rounded-lg text-[13.5px] text-white/50 hover:text-white/[0.85] hover:bg-white/[0.06] transition-all">
            <SunIcon />
            Light Mode
          </button>
          <button
            onClick={() => { navigate('/settings'); onNavigate?.(); }}
            className="w-full flex items-center gap-[10px] px-[10px] py-[9px] rounded-lg text-[13.5px] text-white/50 hover:text-white/[0.85] hover:bg-white/[0.06] transition-all"
          >
            <SettingsIcon />
            Settings
          </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-[10px] px-[10px] py-[9px] rounded-lg text-[13.5px] text-white/50 hover:text-white/[0.85] hover:bg-white/[0.06] transition-all"
          >
            <LogoutIcon />
            Logout
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-bg">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col w-[220px] shrink-0 fixed top-0 left-0 bottom-0 z-10">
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
      <div className="flex-1 flex flex-col overflow-hidden md:ml-[220px]">
        {/* Top bar */}
        <header className="bg-white border-b border-surface-border px-4 md:px-8 h-14 flex items-center justify-between shrink-0 sticky top-0 z-9">
          {/* Left: mobile menu + page title */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 -ml-2 rounded-lg hover:bg-surface-2 transition-colors"
              aria-label="Open menu"
            >
              <svg className="w-5 h-5 text-text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <h1 className="font-display text-xl font-bold text-text-primary">{currentTitle}</h1>
          </div>

          {/* Right: AI button + user */}
          <div className="flex items-center gap-4">
            <button className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-medium text-white bg-accent hover:opacity-90 transition-opacity">
              <SparklesIcon />
              Activate AI Assistant
            </button>

            <div className="flex items-center gap-2 bg-surface-2 rounded-full py-1.5 pl-1.5 pr-3 cursor-pointer">
              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#667eea] to-[#764ba2] flex items-center justify-center text-white text-[11px] font-semibold shrink-0">
                {user ? getInitials(user.email) : 'A'}
              </div>
              {user && (
                <div className="hidden sm:flex flex-col leading-tight">
                  <span className="text-[12.5px] font-medium text-text-primary truncate max-w-[140px]">
                    {user.email.split('@')[0]}
                  </span>
                  <span className="text-[11px] text-text-muted">{capitalize(user.role)}</span>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-7 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
};

export default Layout;
