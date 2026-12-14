import { useEffect, useState, type ReactNode } from 'react';
import type { UserRole } from '../api';

export type WorkspaceView = 'home' | 'setup' | 'timetable' | 'attendance' | 'reports' | 'marks' | 'settings';

type NavItem = {
  id: WorkspaceView;
  label: string;
  shortLabel: string;
  roles: UserRole[];
};

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Overview', shortLabel: 'OV', roles: ['ADMIN', 'HOD', 'TEACHER'] },
  { id: 'timetable', label: 'Weekly timetable', shortLabel: 'TT', roles: ['ADMIN', 'HOD', 'TEACHER'] },
  { id: 'attendance', label: 'Attendance', shortLabel: 'AT', roles: ['ADMIN', 'HOD', 'TEACHER'] },
  { id: 'setup', label: 'College setup', shortLabel: 'CS', roles: ['ADMIN', 'HOD'] },
  { id: 'reports', label: 'Reports', shortLabel: 'RP', roles: ['ADMIN', 'HOD', 'TEACHER'] },
  { id: 'marks', label: 'Marks', shortLabel: 'MK', roles: ['ADMIN', 'HOD', 'TEACHER'] },
  { id: 'settings', label: 'AI configuration', shortLabel: 'AI', roles: ['ADMIN'] },
];

type Props = {
  view: WorkspaceView;
  onSelectView: (next: WorkspaceView) => void;
  userFullName: string;
  userRole: UserRole;
  busy: boolean;
  onLogout: () => void;
  children: ReactNode;
};

export function AppShell({
  view,
  onSelectView,
  userFullName,
  userRole,
  busy,
  onLogout,
  children,
}: Props): React.JSX.Element {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const visibleItems = NAV_ITEMS.filter(item => item.roles.includes(userRole));
  const activeTitle = visibleItems.find(item => item.id === view)?.label ?? 'Overview';

  function selectNav(next: WorkspaceView) {
    onSelectView(next);
    setDrawerOpen(false);
  }

  return (
    <div className={collapsed ? 'app-shell sidebar-collapsed' : 'app-shell'}>
      {drawerOpen && (
        <div
          className="drawer-backdrop"
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      <aside
        className={drawerOpen ? 'app-sidebar open' : 'app-sidebar'}
        aria-label="Primary navigation"
      >
        <div className="sidebar-brand">
          <div className="brand-lockup">
            <span className="brand-mark small">P</span>
            {!collapsed && (
              <div className="brand-copy">
                <strong>PAMS</strong>
                <span>College workspace</span>
              </div>
            )}
          </div>
          <button
            type="button"
            className="icon-button sidebar-collapse-btn"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed(value => !value)}
          >
            {collapsed ? '»' : '«'}
          </button>
        </div>

        <nav className="sidebar-nav">
          <p className="sidebar-group-label">{collapsed ? 'NAV' : 'WORKSPACE'}</p>
          {visibleItems.map(item => (
            <button
              key={item.id}
              type="button"
              className={view === item.id ? 'sidebar-link active' : 'sidebar-link'}
              aria-current={view === item.id ? 'page' : undefined}
              onClick={() => selectNav(item.id)}
              title={collapsed ? item.label : undefined}
            >
              <span className="sidebar-badge" aria-hidden="true">{item.shortLabel}</span>
              {!collapsed && <span>{item.label}</span>}
            </button>
          ))}

          {(userRole === 'ADMIN' || userRole === 'HOD') && !collapsed && (
            <div className="sidebar-planned" aria-label="Upcoming modules">
              <p className="sidebar-group-label">PLANNED MODULES</p>
              <span className="sidebar-planned-item">Question papers · Soon</span>
            </div>
          )}
        </nav>

        {!collapsed && (
          <div className="sidebar-foot">
            Session held in memory for this tab.
          </div>
        )}
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-button mobile-menu-btn"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(value => !value)}
            >
              ☰
            </button>
            <strong className="topbar-title">{activeTitle}</strong>
          </div>

          <div className="account-area">
            <div className="account-copy">
              <strong>{userFullName}</strong>
              <span className="role-pill">{userRole}</span>
            </div>
            <button
              className="secondary-button"
              type="button"
              onClick={onLogout}
              disabled={busy}
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="workspace-content">{children}</main>
      </div>
    </div>
  );
}
