---
name: btai-app-shell
description: >-
  Implements btai.work AppLayout and PublicLayout with showcase theme
  (ref-bottom-nav, ref-panel chrome). Mobile bottom nav, desktop sidebar,
  auth guard, CreditDisplay, LocaleSwitcher. Theme via ThemeProvider.
---

# btai App Shell

## Layouts

| Layout | Routes | Shell |
|--------|--------|-------|
| `PublicLayout` | `/`, `/login` | Minimal header or none; no auth guard |
| `AppLayout` | `/crews`, `/crews/:id/run`, `/tasks/:id`, `/wallet` | Full shell + auth guard |

```tsx
// App.tsx pattern
<Route element={<PublicLayout />}>
  <Route path="/" element={<LandingPage />} />
  <Route path="/login" element={<LoginPage />} />
</Route>
<Route element={<AuthGuard><AppLayout /></AuthGuard>}>
  <Route path="/crews" element={<CrewsPage />} />
  <Route path="/crews/:id/run" element={<RunPage />} />
  <Route path="/tasks/:id" element={<TaskPage />} />
  <Route path="/wallet" element={<WalletPage />} />
</Route>
```

**Route migration:** `/catalog` → `/crews`; `/execute` → `/crews/:id/run` (add redirects).

## Mobile (< lg)

```
┌─────────────────────────────┐
│ InstallBanner (optional)    │
│ AppHeader: logo, Cr, locale │
├─────────────────────────────┤
│         <Outlet />          │
├─────────────────────────────┤
│ MobileBottomNav (4 tabs)    │  ← pb-safe
└─────────────────────────────┘
```

### MobileBottomNav (4 tabs)

Shared config: `navTabs` in `apps/web/src/lib/routes.ts` (desktop sidebar uses the same list).
Tasks routes (`/app/tasks`, `/app/tasks/:id`) stay reachable via deep link / Chat — not a nav tab.
Canonical My Crews path: `/app/mycrews` (`/app/my-crews` redirects).

| Tab | Route | Icon label |
|-----|-------|------------|
| Home | `/app` | Workspace |
| My Crews | `/app/mycrews` | My Crews |
| Markets | `/app/markets` | Crew market |
| Profile | `/app/profile` | Profile |

```tsx
<nav className="fixed inset-x-0 bottom-0 border-t border-[var(--color-border)] bg-[var(--color-bg-elevated)] pb-[env(safe-area-inset-bottom)] lg:hidden">
  {/* Equal flex tabs from navTabs, min 44px touch targets */}
</nav>
```

Main content: `pb-20 lg:pb-0` to clear bottom nav.

## Desktop (lg+, 1024px)

```
┌──────────┬──────────────────────────────┐
│ Sidebar  │ AppHeader: SearchBar, Cr, 🌐 │
│ 240px    ├──────────────────────────────┤
│          │         <Outlet />           │
└──────────┴──────────────────────────────┘
```

- `DesktopSidebar`: fixed 240px, vertical nav links
- `AppHeader`: `SearchBar`, `CreditDisplay`, `LocaleSwitcher`
- Hide `MobileBottomNav` at `lg:`

## Shell components

| Component | REQ | Spec |
|-----------|-----|------|
| `CreditDisplay` | REQ-UI-05 | `Intl.NumberFormat(locale)`; i18n `credits.unit`; links `/wallet`; bootstrap API balance |
| `LocaleSwitcher` | REQ-UI-04 | Globe + EN/繁/简; writes `packages/sync` locale outbox |
| `InstallBanner` | REQ-UI-03 | Non-intrusive top bar; `beforeinstallprompt`; iOS "分享 → 加入主畫面" |
| `SearchBar` | — | Desktop header only; crew search |

**Copy rule:** Never show "token", "model", or provider names in shell UI.

## Auth guard

```tsx
function AuthGuard({ children }: { children: React.ReactNode }) {
  const { session, loading } = useSession();
  if (loading) return <ShellSkeleton />;
  if (!session) return <Navigate to="/login" replace />;
  return children;
}
```

## REQ-UI checklist

- [ ] **REQ-UI-01** — Single `AppLayout` wraps all authenticated routes; pages only fill `<Outlet />`
- [ ] **REQ-UI-02** — Shell uses `tokens.css`; no `#6c63ff` / `#0f0f1a`
- [ ] **REQ-UI-03** — PWA PNG 192/512; install banner; `safe-area-inset-bottom`
- [ ] **REQ-UI-04** — `LocaleSwitcher` in header; locale persists via sync
- [ ] **REQ-UI-05** — `CreditDisplay` always visible when logged in

## File structure

```
apps/web/src/
├── layouts/
│   ├── AppLayout.tsx
│   ├── PublicLayout.tsx
│   ├── AppHeader.tsx
│   ├── DesktopSidebar.tsx
│   └── MobileBottomNav.tsx
├── components/shell/
│   ├── CreditDisplay.tsx
│   ├── LocaleSwitcher.tsx
│   ├── InstallBanner.tsx
│   └── SearchBar.tsx
└── App.tsx                 # Router + layout selection
```

## Acceptance

- 360px width: no horizontal overflow
- Keyboard focus visible on all nav items
- `prefers-reduced-motion` respected
- All authenticated pages share identical header/nav
