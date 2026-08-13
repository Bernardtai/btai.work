import { describe, expect, it, vi, beforeEach } from 'vitest';
import { triggerCreditRefreshOnTerminalTask } from './creditRefresh';

describe('creditRefresh', () => {
  let refreshMock: () => Promise<unknown>;

  beforeEach(() => {
    refreshMock = vi.fn().mockResolvedValue({ wallet: { available_credits: 42 } }) as () => Promise<unknown>;
  });

  it('calls refresh when task status is succeeded', async () => {
    await triggerCreditRefreshOnTerminalTask(refreshMock, 'succeeded');
    expect(vi.mocked(refreshMock)).toHaveBeenCalledTimes(1);
  });

  it('calls refresh when task status is failed', async () => {
    await triggerCreditRefreshOnTerminalTask(refreshMock, 'failed');
    expect(vi.mocked(refreshMock)).toHaveBeenCalledTimes(1);
  });

  it('calls refresh when task status is cancelled', async () => {
    await triggerCreditRefreshOnTerminalTask(refreshMock, 'cancelled');
    expect(vi.mocked(refreshMock)).toHaveBeenCalledTimes(1);
  });

  it('does NOT call refresh when task status is running', async () => {
    await triggerCreditRefreshOnTerminalTask(refreshMock, 'running');
    expect(vi.mocked(refreshMock)).not.toHaveBeenCalled();
  });

  it('does NOT call refresh when task status is queued', async () => {
    await triggerCreditRefreshOnTerminalTask(refreshMock, 'queued');
    expect(vi.mocked(refreshMock)).not.toHaveBeenCalled();
  });

  it('does NOT call refresh when refresh is undefined', async () => {
    // Should not throw
    await triggerCreditRefreshOnTerminalTask(undefined, 'succeeded');
  });

  it('swallows refresh errors so polling is never broken', async () => {
    const failingRefresh = vi.fn().mockRejectedValue(new Error('network down')) as () => Promise<unknown>;
    await triggerCreditRefreshOnTerminalTask(failingRefresh, 'succeeded');
    expect(vi.mocked(failingRefresh)).toHaveBeenCalledTimes(1);
  });
});
