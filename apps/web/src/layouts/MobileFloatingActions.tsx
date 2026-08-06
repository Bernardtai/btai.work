import { useState } from 'react';
import { List } from 'lucide-react';
import { ChatListDrawer } from '../components/chat/ChatListDrawer';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';

/** Home-only floating action: chat history. My Crews lives in bottom nav / sidebar. */
export function MobileFloatingActions() {
  const locale = useLocale();
  const [chatListOpen, setChatListOpen] = useState(false);

  return (
    <>
      <div className="pointer-events-none fixed top-0 left-0 z-[var(--z-header)] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] lg:hidden">
        <div className="pointer-events-auto">
          <button
            type="button"
            className="ref-floating-action"
            aria-label={t(locale, 'chat.title')}
            onClick={() => setChatListOpen(true)}
          >
            <List aria-hidden />
          </button>
        </div>
      </div>
      <ChatListDrawer open={chatListOpen} onClose={() => setChatListOpen(false)} />
    </>
  );
}
