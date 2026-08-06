import { useLocale, useLocaleActions } from '../../hooks/useLocale';

const LABELS: Record<string, string> = {
  en: 'EN',
  'zh-TW': '繁',
  'zh-CN': '简',
};

export function LocaleSwitcher() {
  const locale = useLocale();
  const { cycleLocale } = useLocaleActions();

  return (
    <button
      type="button"
      className="ref-arrow-button"
      aria-label="Switch locale"
      onClick={cycleLocale}
    >
      <span className="text-[0.65rem] font-bold">{LABELS[locale] ?? 'EN'}</span>
    </button>
  );
}
