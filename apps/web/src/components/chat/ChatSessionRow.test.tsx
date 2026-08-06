import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ChatSessionRow } from './ChatSessionRow';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'zh-TW',
}));

vi.mock('./chatSessions', () => ({
  isChatSessionPinned: () => false,
  renameChatSession: vi.fn(),
  togglePinChatSession: vi.fn(),
  deleteChatSession: vi.fn(),
}));

describe('ChatSessionRow', () => {
  it('renders file icon from output_mime_type and truncatable title', () => {
    const html = renderToStaticMarkup(
      createElement(ChatSessionRow, {
        sessionId: 'chat_1',
        title: '做一份很長的純文字 PDF 報告標題會被截斷顯示',
        outputMimeType: 'application/pdf',
        selected: true,
        timeLabel: '2 min',
      }),
    );
    expect(html).toContain('data-testid="chat-session-file-icon"');
    expect(html).toContain('/file-icons/pdf.svg');
    expect(html).toContain('ref-chat-row-selected');
    expect(html).toContain('ref-chat-row-title');
    expect(html).toContain('做一份很長的純文字 PDF');
    expect(html).toContain('alt=""');
  });

  it('falls back to md icon when metadata missing', () => {
    const html = renderToStaticMarkup(
      createElement(ChatSessionRow, {
        sessionId: 'chat_2',
        title: 'unknown session',
      }),
    );
    expect(html).toContain('/file-icons/md.svg');
  });

  it('uses expected_output_type when mime absent', () => {
    const html = renderToStaticMarkup(
      createElement(ChatSessionRow, {
        sessionId: 'chat_3',
        title: 'video draft',
        expectedOutputType: 'video',
      }),
    );
    expect(html).toContain('/file-icons/mp4.svg');
  });

  it('renders skeleton with icon slot', () => {
    const html = renderToStaticMarkup(
      createElement(ChatSessionRow, {
        sessionId: 'sk',
        title: '',
        loading: true,
      }),
    );
    expect(html).toContain('chat-session-row-skeleton');
    expect(html).toContain('ref-chat-row-icon-skeleton');
  });
});
