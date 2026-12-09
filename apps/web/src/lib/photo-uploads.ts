import { ApiError } from './api/http';

/**
 * The photos of a new post are sent AS SOON AS THEY ARE PICKED, two or three at a time, so pressing "Post" only has to wait for the last ones.
 * Each photo is made smaller on the phone first (see shrinkImage). The server checks every photo again and never trusts the phone.
 *
 * The queue follows the server's limits (30 uploads in 10 minutes, 150 a day): it sends only a few at once, and when the server says
 * "too many" with a time to wait, it waits that long and goes on. A daily limit has no short wait, so that photo is marked "failed"
 * and the person is told. Nothing here keeps a photo after the person leaves the screen (`dispose`), and the server removes
 * uploads that no post uses after 24 hours.
 */

export type PhotoState = 'waiting' | 'sending' | 'done' | 'failed';

export interface PhotoItem {
  id: number;
  file: File;
  /** A temporary address to show the picture with. The queue frees it when the photo is removed or the screen closes. */
  url: string;
  width: number | null;
  height: number | null;
  state: PhotoState;
  /** 0 to 1 while sending, 1 when the server has it. */
  progress: number;
  /** The safe address the server gave (/uploads/<name>), once the photo is done. */
  remote: string | null;
  /** What to tell the person when the photo failed. */
  problem: string | null;
}

export interface PhotoQueueState {
  items: readonly PhotoItem[];
  /** When the server asked us to wait: the time (in milliseconds) the queue goes on. null = not waiting. */
  waitUntil: number | null;
}

export interface PhotoQueueOptions {
  /** Makes the file smaller. It must not throw; if it does, the original is sent. */
  prepare: (file: File) => Promise<File>;
  /** Sends one file and reports how much has gone (0 to 1). Throws an ApiError when the server refuses. */
  send: (file: File, report: (fraction: number) => void, signal: AbortSignal) => Promise<string>;
  /** Turns an error into a short sentence for the person. */
  describe: (error: unknown) => string;
  /** How many photos are sent at the same time. */
  concurrency?: number;
  /** The longest wait (in seconds) the queue does by itself. A longer wait means "come back later": the photo fails. */
  maxWaitSec?: number;
  /** How many times one photo may wait for the server before it fails. */
  maxWaits?: number;
  now?: () => number;
}

export interface NewPhoto {
  file: File;
  url: string;
  width: number | null;
  height: number | null;
}

const clamp = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

export class PhotoQueue {
  private state: PhotoQueueState = { items: [], waitUntil: null };
  private readonly listeners = new Set<() => void>();
  private readonly controllers = new Map<number, AbortController>();
  private readonly waits = new Map<number, number>();
  private readonly idleWaiters: Array<() => void> = [];
  private running = 0;
  private nextId = 1;
  private pausedUntil = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly concurrency: number;
  private readonly maxWaitSec: number;
  private readonly maxWaits: number;
  private readonly now: () => number;

  constructor(private readonly options: PhotoQueueOptions) {
    this.concurrency = options.concurrency ?? 3;
    this.maxWaitSec = options.maxWaitSec ?? 60;
    this.maxWaits = options.maxWaits ?? 3;
    this.now = options.now ?? Date.now;
  }

  /* ----- for React (useSyncExternalStore) ----- */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = (): PhotoQueueState => this.state;

  /* ----- what the person does ----- */

  /** Puts photos at the end of the list and starts sending them. */
  add(photos: readonly NewPhoto[]): void {
    if (photos.length === 0) return;
    const fresh: PhotoItem[] = photos.map((p) => ({ ...p, id: this.nextId++, state: 'waiting', progress: 0, remote: null, problem: null }));
    this.set([...this.state.items, ...fresh]);
    this.pump();
  }

  remove(id: number): void {
    const item = this.state.items.find((i) => i.id === id);
    if (!item) return;
    this.release(id);
    this.waits.delete(id);
    URL.revokeObjectURL(item.url);
    this.set(this.state.items.filter((i) => i.id !== id));
    this.pump();
  }

  /** The first photo is the big one in the feed. */
  makeFirst(id: number): void {
    const item = this.state.items.find((i) => i.id === id);
    if (!item || this.state.items[0]?.id === id) return;
    this.set([item, ...this.state.items.filter((i) => i.id !== id)]);
  }

  /** Sends a failed photo again. */
  retry(id: number): void {
    if (!this.state.items.some((i) => i.id === id && i.state === 'failed')) return;
    this.waits.delete(id);
    this.patch(id, { state: 'waiting', progress: 0, problem: null });
    this.pump();
  }

  /** Resolves when no photo is waiting or being sent any more (each is then done or failed). */
  settled(): Promise<void> {
    return this.idle() ? Promise.resolve() : new Promise<void>((resolve) => this.idleWaiters.push(resolve));
  }

  /** Takes every photo away (the person chose a video instead). Same as `dispose`: the queue can be used again afterwards. */
  clear(): void {
    this.dispose();
  }

  /** The screen closes: stop everything and give the temporary addresses back. A photo the server already has is cleaned up there after 24 hours. */
  dispose(): void {
    for (const control of this.controllers.values()) control.abort();
    this.controllers.clear();
    this.running = 0;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pausedUntil = 0;
    this.waits.clear();
    for (const item of this.state.items) URL.revokeObjectURL(item.url);
    this.set([], null);
  }

  /* ----- inside ----- */

  /** Cancels the upload of one photo and frees its place in the line at once, even if the sender is slow to notice the cancel. */
  private release(id: number): void {
    const control = this.controllers.get(id);
    if (!control) return;
    control.abort();
    this.controllers.delete(id);
    this.running -= 1;
  }

  private idle(): boolean {
    return this.state.items.every((i) => i.state === 'done' || i.state === 'failed');
  }

  private set(items: readonly PhotoItem[], waitUntil: number | null = this.state.waitUntil): void {
    this.state = { items, waitUntil };
    for (const listener of [...this.listeners]) listener();
    if (this.idle()) for (const resolve of this.idleWaiters.splice(0)) resolve();
  }

  private patch(id: number, change: Partial<PhotoItem>): void {
    if (!this.state.items.some((i) => i.id === id)) return;
    this.set(this.state.items.map((i) => (i.id === id ? { ...i, ...change } : i)));
  }

  private setWait(waitUntil: number | null): void {
    if (this.state.waitUntil !== waitUntil) this.set(this.state.items, waitUntil);
  }

  /** How many seconds the server asked us to wait, or null when there is no short wait (then the photo fails). */
  private waitFor(error: unknown): number | null {
    if (!(error instanceof ApiError) || error.status !== 429) return null;
    const sec = (error.details as { retryAfterSec?: unknown } | undefined)?.retryAfterSec;
    return typeof sec === 'number' && sec > 0 && sec <= this.maxWaitSec ? sec : null;
  }

  private pump(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const now = this.now();
    if (now < this.pausedUntil) {
      this.setWait(this.pausedUntil);
      this.timer = setTimeout(() => {
        this.timer = null;
        this.pump();
      }, this.pausedUntil - now);
      return;
    }
    this.setWait(null);
    while (this.running < this.concurrency) {
      const next = this.state.items.find((i) => i.state === 'waiting');
      if (!next) break;
      void this.run(next.id);
    }
  }

  private async run(id: number): Promise<void> {
    const item = this.state.items.find((i) => i.id === id);
    if (!item) return;
    const control = new AbortController();
    this.controllers.set(id, control);
    this.running += 1;
    this.patch(id, { state: 'sending', progress: 0, problem: null });
    try {
      let ready = item.file;
      try {
        ready = await this.options.prepare(item.file);
      } catch {
        /* the original is sent */
      }
      if (control.signal.aborted) return;
      const remote = await this.options.send(
        ready,
        (fraction) => {
          if (!control.signal.aborted) this.patch(id, { progress: clamp(fraction) });
        },
        control.signal,
      );
      if (control.signal.aborted) return;
      this.patch(id, { state: 'done', progress: 1, remote });
    } catch (error) {
      if (control.signal.aborted) return;
      const wait = this.waitFor(error);
      const tries = this.waits.get(id) ?? 0;
      if (wait !== null && tries < this.maxWaits) {
        this.waits.set(id, tries + 1);
        this.pausedUntil = Math.max(this.pausedUntil, this.now() + wait * 1000);
        this.patch(id, { state: 'waiting', progress: 0 });
      } else {
        this.patch(id, { state: 'failed', problem: this.options.describe(error) });
      }
    } finally {
      // Not when the photo was removed meanwhile: its place in the line was already freed.
      if (this.controllers.get(id) === control) {
        this.controllers.delete(id);
        this.running -= 1;
      }
      this.pump();
    }
  }
}
