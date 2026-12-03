import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../lib/auth.jsx';
import { subscribeEvents } from '../lib/events.js';
import { initials } from '../lib/format.js';
import { ArchiveIcon, CheckListIcon, FolderIcon, Logo, LogoutIcon, ShieldIcon, UserDocIcon } from './Icons.jsx';
import NotificationBell from './NotificationBell.jsx';

export default function Layout() {
  const { user, isReviewer, isAdmin, logout, refreshUser } = useAuth();
  const [version, setVersion] = useState(0);
  const [notificationsKey, setNotificationsKey] = useState(0);
  const [live, setLive] = useState(false);
  const [focusId, setFocusId] = useState(null);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  // One live connection per tab: lists, the bell and the account refresh themselves when told to.
  useEffect(
    () =>
      subscribeEvents(
        (name) => {
          if (name === 'documents' || name === 'folders') refresh();
          else if (name === 'notification') setNotificationsKey((k) => k + 1);
          else if (name === 'account') refreshUser();
        },
        { onStatus: setLive }
      ),
    [refresh, refreshUser]
  );

  const nav = [
    { to: '/', label: 'Directory', icon: FolderIcon, end: true },
    { to: '/mine', label: 'My uploads', icon: UserDocIcon },
    ...(isReviewer ? [{ to: '/review', label: 'Review queue', icon: CheckListIcon }] : []),
    { to: '/archive', label: 'Archive', icon: ArchiveIcon },
    ...(isAdmin ? [{ to: '/admin', label: 'Admin', icon: ShieldIcon }] : []),
  ];

  const linkClass = ({ isActive }) =>
    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <div className="min-h-screen lg:pl-60">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2 px-5">
          <Logo />
          <span className="text-lg font-bold tracking-tight">DocFlow</span>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-4">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkClass}>
              <Icon /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4 text-xs text-slate-400">
          Signed in as <span className="font-medium capitalize text-slate-600">{user.role}</span>
        </div>
      </aside>

      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <Logo className="h-7 w-7" />
            <span className="font-bold">DocFlow</span>
          </div>
          <div className="flex-1" />
          <NotificationBell reloadKey={notificationsKey} live={live} onChange={refresh} onOpenDocument={setFocusId} />
          <div className="flex items-center gap-3 border-l border-slate-200 pl-3">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
              {initials(user.fullName)}
            </span>
            <div className="hidden leading-tight sm:block">
              <p className="text-sm font-medium">{user.fullName}</p>
              <p className="text-xs text-slate-400">{user.department}</p>
            </div>
            <button
              onClick={logout}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogoutIcon />
            </button>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2 lg:hidden">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkClass}>
              <Icon className="h-4 w-4" /> <span className="whitespace-nowrap">{label}</span>
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <Outlet context={{ version, refresh, focusId, clearFocus: () => setFocusId(null) }} />
      </main>
    </div>
  );
}
