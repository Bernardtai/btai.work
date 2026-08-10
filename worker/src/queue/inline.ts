import type { TaskQueueMessage } from './message';

export type InlineQueueHandler = (message: TaskQueueMessage) => Promise<void>;

/** Optional: keep the Worker isolate alive for fire-and-forget handlers (wrangler/local). */
export type InlineWaitUntil = (promise: Promise<unknown>) => void;

let inlineQueue: InlineTaskQueue | undefined;

export function getInlineTaskQueue(): InlineTaskQueue {
  if (!inlineQueue) {
    inlineQueue = new InlineTaskQueue();
  }
  return inlineQueue;
}

export function resetInlineTaskQueue(): void {
  inlineQueue = undefined;
}

/**
 * Local / test stand-in for Cloudflare Queue.
 *
 * `send` enqueues and returns immediately (Queue-aligned). The handler runs
 * fire-and-forget in the background — never `await` the full `executeTask`
 * pipeline on the createTask HTTP path.
 *
 * Without `waitUntil`, workerd cancels that promise when the createTask
 * response completes — leaving tasks stuck at `running` with steps `pending`.
 * Callers should pass `executionCtx.waitUntil` in live wrangler inline mode.
 */
export class InlineTaskQueue {
  readonly consumed: TaskQueueMessage[] = [];
  private handler: InlineQueueHandler | null = null;
  private waitUntil: InlineWaitUntil | null = null;
  private pending: Promise<void>[] = [];

  setHandler(handler: InlineQueueHandler): void {
    this.handler = handler;
  }

  /** Bind request ExecutionContext.waitUntil so background execute survives the HTTP response. */
  setWaitUntil(waitUntil: InlineWaitUntil | null): void {
    this.waitUntil = waitUntil;
  }

  async send(message: TaskQueueMessage): Promise<void> {
    this.consumed.push(message);
    if (!this.handler) return;

    const run = this.handler;
    const work = Promise.resolve()
      .then(() => run(message))
      .catch((error) => {
        // executeTask already marks the task failed; log so local dev is visible.
        console.error('[inline-queue] background handler failed', error);
      })
      .finally(() => {
        const idx = this.pending.indexOf(work);
        if (idx >= 0) this.pending.splice(idx, 1);
      });
    this.pending.push(work);
    // Keep isolate alive across the createTask response (local inline mode).
    this.waitUntil?.(work);
    // Intentionally do NOT await — align with CF Queue: enqueue then return.
  }

  async sendBatch(messages: Iterable<{ body: TaskQueueMessage }>): Promise<void> {
    for (const message of messages) {
      await this.send(message.body);
    }
  }

  /** Wait until all fire-and-forget handlers settle (tests / local helpers). */
  async drain(): Promise<void> {
    // Handlers may enqueue more work; loop until idle — and confirm idle holds for
    // a macrotask tick, so work scheduled after the last handler resolves is caught.
    for (;;) {
      while (this.pending.length > 0) {
        const batch = this.pending.slice();
        await Promise.all(batch);
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (this.pending.length === 0) return;
    }
  }

  get pendingCount(): number {
    return this.pending.length;
  }
}
