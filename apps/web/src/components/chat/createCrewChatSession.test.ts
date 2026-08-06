import { beforeEach, describe, expect, it, vi } from 'vitest';

const createChatSessionApi = vi.fn();
const postChatMessageApi = vi.fn();

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return {
    ...actual,
    api: {
      ...actual.api,
      createChatSession: createChatSessionApi,
      postChatMessage: postChatMessageApi,
    },
  };
});

import { createCrewChatSession } from './chatSessions';

function sessionDetail(id: string) {
  const now = new Date().toISOString();
  return {
    id,
    title: 'Snow Scene Short',
    status: 'active' as const,
    pinned: false,
    crew_ref: 'official.snow-scene-short',
    last_message_at: null,
    message_count: 0,
    created_at: now,
    updated_at: now,
    messages: [],
    cursor_seq: 0,
  };
}

describe('createCrewChatSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createChatSessionApi
      .mockResolvedValueOnce(sessionDetail('chat_first'))
      .mockResolvedValueOnce(sessionDetail('chat_second'));
  });

  it('creates a fresh server session for every Build without posting a fake user message', async () => {
    const input = {
      title: 'Snow Scene Short',
      crewId: 'official.snow-scene-short',
      crewDescription: 'Turns a photo into a short.',
      inputQuestion: 'Please provide the Photo.',
    };

    const first = await createCrewChatSession(input);
    const second = await createCrewChatSession(input);

    expect(first.id).toBe('chat_first');
    expect(second.id).toBe('chat_second');
    expect(createChatSessionApi).toHaveBeenCalledTimes(2);
    expect(createChatSessionApi).toHaveBeenCalledWith({
      title: 'Snow Scene Short',
      crew_ref: 'official.snow-scene-short',
    });
    expect(postChatMessageApi).not.toHaveBeenCalled();
  });

  it('seeds the visible conversation with an Assistant input question and Crew context', async () => {
    const chat = await createCrewChatSession({
      title: 'Snow Scene Short',
      crewId: 'official.snow-scene-short',
      crewDescription: 'Turns a photo into a short.',
      inputQuestion: 'Please provide the Photo.',
    });

    expect(chat.crewId).toBe('official.snow-scene-short');
    expect(chat.crewTitle).toBe('Snow Scene Short');
    expect(chat.crewDescription).toBe('Turns a photo into a short.');
    expect(chat.messages).toEqual([
      expect.objectContaining({
        sender: 'ai',
        text: 'Please provide the Photo.',
        clientSeed: true,
      }),
    ]);
  });
});
