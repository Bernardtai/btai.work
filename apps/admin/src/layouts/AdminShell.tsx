import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

const NAV = [
  { to: '/users', label: '用戶' },
  { to: '/workers', label: '員工' },
  { to: '/crew', label: 'Crew' },
  { to: '/usage', label: '用量' },
] as const;

export function AdminShell() {
  const { admin, logout } = useAuth();
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNavOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  useEffect(() => {
    document.body.classList.toggle('nav-open', navOpen);
    return () => document.body.classList.remove('nav-open');
  }, [navOpen]);

  return (
    <div className={`shell${navOpen ? ' shell-nav-open' : ''}`}>
      <header className="mobile-header">
        <button
          type="button"
          className="nav-toggle"
          aria-label={navOpen ? '關閉選單' : '開啟選單'}
          aria-expanded={navOpen}
          onClick={() => setNavOpen((v) => !v)}
        >
          <span className="nav-toggle-bar" />
          <span className="nav-toggle-bar" />
          <span className="nav-toggle-bar" />
        </button>
        <div className="mobile-brand">
          btai.work
          <span>營運台</span>
        </div>
        <div className="mobile-user" title={admin?.username}>
          {admin?.username}
        </div>
      </header>

      <div
        className="nav-backdrop"
        aria-hidden={!navOpen}
        onClick={() => setNavOpen(false)}
      />

      <aside className="sidebar" aria-hidden={false}>
        <div className="brand">
          btai.work
          <span>營運台 · admin</span>
        </div>
        <nav className="nav">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => (isActive ? 'active' : undefined)}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div>登入身分：{admin?.username}</div>
          <button type="button" className="btn btn-secondary" onClick={() => void logout()}>
            登出
          </button>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
