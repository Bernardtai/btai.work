import { describe, expect, it } from 'vitest';
import {
  lastOrphanUserMessage,
  sessionIdsRemovedByStaleList,
  type ChatSession,
} from './chatSessions';

function session(partial: Partial<ChatSession> & Pick<ChatSession, 'id' | 'messages'>): ChatSession {
  return {
    title: 't',
    creator: 'you',
    credits: '—',
    timeLabel: 'New',
    status: 'ongoing',
    icon: {} as ChatSession['icon'],
    ...partial,
  };
}

describe('sessionIdsRemovedByStaleList', () => {
  it('does not drop a session created while the list request was in flight', () => {
    expect(
      sessionIdsRemovedByStaleList(
        ['chat_old', 'chat_new'],
        ['chat_old'],
        ['chat_old'],
      ),
    ).toEqual([]);
  });

  it('drops server ids that disappeared and were already known at fetch start', () => {
    expect(
      sessionIdsRemovedByStaleList(
        ['chat_old', 'chat_gone'],
        ['chat_old'],
        ['chat_old', 'chat_gone'],
      ),
    ).toEqual(['chat_gone']);
  });

  it('keeps local-only sessions even when the list omits them', () => {
    expect(
      sessionIdsRemovedByStaleList(
        ['chat-local-1', 'chat_old'],
        ['chat_old'],
        ['chat-local-1', 'chat_old'],
      ),
    ).toEqual([]);
  });
});

describe('lastOrphanUserMessage', () => {
  it('returns the last user message when the assistant never replied', () => {
    const orphan = lastOrphanUserMessage(
      session({
        id: 'chat_1',
        messages: [
          { id: 'u1', sender: 'user', text: 'make a PDF', time: '12:00', clientMessageId: 'local-1' },
        ],
      }),
    );
    expect(orphan?.clientMessageId).toBe('local-1');
  });

  it('returns null when the last turn is already an assistant reply', () => {
    expect(
      lastOrphanUserMessage(
        session({
          id: 'chat_1',
          messages: [
            { id: 'u1', sender: 'user', text: 'make a PDF', time: '12:00' },
            { id: 'a1', sender: 'ai', text: 'ok', time: '12:01' },
          ],
        }),
      ),
    ).toBeNull();
  });
});
