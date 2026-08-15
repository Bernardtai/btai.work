---
name: btai-app-shell
description: >-
  Implements btai.work AppLayout and PublicLayout with showcase theme.
  Desktop top SessionTabs (Home + chat tabs + Credits + Profile dropdown);
  mobile side-menu-only navigation. Auth guard, CreditDisplay, LocaleSwitcher.
  Theme via ThemeProvider.
---

# btai App Shell

## Layouts

| Layout | Routes | Shell |
|--------|--------|-------|
| `PublicLayout` | `/`, `/login` | Minimal header or none; no auth guard |
| `AppLayout` | `/app/*`, `/crews`, `/tasks/:id`, `/wallet` | Full shell + auth guard |

```tsx
// App.tsx pattern
<Route element={<PublicLayout />}>
  <Route path="/" element={<LandingPage />} />
  <Route path="/login" element={<LoginPage />} />
</Route>
<Route element={<AuthGuard><AppLayout /></AuthGuard>}>
  <Route path="/app" element={<HomePage />} />
  <Route path="/app/chats/:sessionId" element={<ChatSessionPage />} />
  <Route path="/app/markets" element={<MarketsPage />} />
  <Route path="/wallet" element={<WalletPage />} />
</Route>
```

## Mobile (< lg)

```
┌─────────────────────────────┐
│ InstallBanner (optional)    │
│ Hamburger → MobileSessionMenu│
├─────────────────────────────┤
│         <Outlet />          │
└─────────────────────────────┘
```

### MobileSessionMenu (sole primary nav)

Left slide-in panel opened from top-left hamburger on all mobile routes (including Home):
- Profile + Credits + Locale / Theme
- `navTabs`: Home / My Crews / Markets / Profile
- Recent chat sessions list

**No** `MobileBottomNav` and **no** floating chat FAB.

Tasks routes (`/app/tasks`, `/app/tasks/:id`) stay reachable via deep link / Chat — not a nav tab.
Canonical My Crews path: `/app/mycrews` (`/app/my-crews` redirects).

Main content: `app-main--mobile-shell` adds top padding for the hamburger.

## Desktop (lg+, 1024px)

```
┌──────────────────────────────────────────────┐
│ SessionTabs: Home | chat tabs | Cr | Profile │
├──────────────────────────────────────────────┤
│                 <Outlet />                   │
└──────────────────────────────────────────────┘
```

- **No desktop sidebar** — full-width content
- `SessionTabs`: Home button + up to 12 chat session tabs + `CreditDisplay` + `ProfileDropdown`
- Chat session desktop: left chat / right Crew workspace split

## Shell components

| Component | REQ | Spec |
|-----------|-----|------|
| `CreditDisplay` | REQ-UI-05 | `Intl.NumberFormat(locale)`; i18n `credits.unit`; links `/wallet`; bootstrap API balance; desktop strip + mobile menu |
| `LocaleSwitcher` | REQ-UI-04 | Globe + EN/繁/简; in Profile dropdown (desktop) and MobileSessionMenu |
| `InstallBanner` | REQ-UI-03 | Non-intrusive top bar; `beforeinstallprompt`; iOS "分享 → 加入主畫面" |
| `ProfileDropdown` | — | Desktop trailing menu → profile pages + logout + locale/theme |
| `SessionTabs` | — | Desktop-only top bar |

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
- [ ] **REQ-UI-04** — `LocaleSwitcher` in profile dropdown / mobile menu; locale persists via sync
- [ ] **REQ-UI-05** — `CreditDisplay` always visible when logged in (desktop strip / mobile menu)

## File structure

```
apps/web/src/
├── layouts/
│   ├── AppLayout.tsx
│   └── PublicLayout.tsx
├── components/
│   ├── chat/
│   │   ├── SessionTabs.tsx
│   │   └── MobileSessionMenu.tsx
│   └── shell/
│       ├── CreditDisplay.tsx
│       ├── ProfileDropdown.tsx
│       ├── LocaleSwitcher.tsx
│       ├── InstallBanner.tsx
│       └── ThemeModeToggle.tsx
└── App.tsx
```

## Acceptance

- 360px width: no horizontal overflow
- Keyboard focus visible on all nav items
- `prefers-reduced-motion` respected
- Desktop: no sidebar; Credits + Profile in top strip
- Mobile: side menu only; no bottom nav
