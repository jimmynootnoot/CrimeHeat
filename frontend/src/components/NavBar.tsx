import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { APP_NAME } from '../api/client';
import { ROLE_LABELS, type UserRole } from '../types';
import { Brand } from './ui/Brand';

const links: { to: string; label: string; roles: UserRole[] }[] = [
  { to: '/dashboard', label: 'Dashboard', roles: ['pnp_personnel', 'admin'] },
  { to: '/map', label: 'Map', roles: ['pnp_personnel', 'admin'] },
  { to: '/records', label: 'Records', roles: ['pnp_personnel', 'admin'] },
  { to: '/upload', label: 'Import', roles: ['pnp_personnel', 'admin'] },
  { to: '/reports', label: 'Reports', roles: ['pnp_personnel', 'admin'] },
  { to: '/admin', label: 'Admin', roles: ['admin'] },
];

export function NavBar() {
  const { user, logout } = useAuth();

  return (
    <header className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-divider bg-paper px-4 shadow-surface md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-5 md:px-6">
      <NavLink to="/dashboard" aria-label={`${APP_NAME} home`} className="my-2.5 w-fit rounded-lg text-ink">
        <Brand />
      </NavLink>
      <nav aria-label="Main navigation" className="col-span-2 row-start-2 flex min-w-0 gap-1 overflow-x-auto py-1.5 md:col-span-1 md:col-start-2 md:row-start-1">
        {links.filter((link) => user && link.roles.includes(user.role)).map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            className={({ isActive }) =>
              `shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold outline-offset-[-2px] ${
                isActive ? 'bg-accent-soft text-accent-strong' : 'text-muted-ink hover:bg-workspace hover:text-ink'
              }`
            }
          >
            {link.label}
          </NavLink>
        ))}
      </nav>
      <div className="col-start-2 row-start-1 flex items-center gap-3 text-sm md:col-start-3">
        {user && (
          <div className="hidden min-w-0 text-right lg:block">
            <p className="max-w-52 truncate text-xs font-semibold text-ink" title={user.email}>{user.email}</p>
            <p className="text-xs text-muted-ink">{ROLE_LABELS[user.role]}</p>
          </div>
        )}
        <button type="button" onClick={logout} className="ui-button whitespace-nowrap">Sign out</button>
      </div>
    </header>
  );
}
