import { CreditDisplay } from '../components/shell/CreditDisplay';
import { LocaleSwitcher } from '../components/shell/LocaleSwitcher';
import { SearchBar } from '../components/shell/SearchBar';
import { ThemeModeToggle } from '../components/shell/ThemeModeToggle';
import { Logo } from '../components/Logo';

export function AppHeader() {
  return (
    <header className="sticky top-0 z-[var(--z-header)] ref-panel !rounded-none !border-x-0 !border-t-0 !shadow-none">
      <div className="ref-page !max-w-none flex min-h-14 items-center gap-4 !py-2">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className="shrink-0 lg:hidden">
            <Logo size="header" to="/app" />
          </div>
          <SearchBar />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <CreditDisplay />
          <ThemeModeToggle />
          <LocaleSwitcher />
        </div>
      </div>
    </header>
  );
}
