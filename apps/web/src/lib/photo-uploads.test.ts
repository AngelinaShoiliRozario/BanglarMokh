import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api/http';
import { PhotoQueue, type NewPhoto } from './photo-uploads';

/** One pending upload that the test can finish, report on, or fail by hand. */
interface Pending {
  file: File;
  signal: AbortSignal;
  report: (fraction: number) => void;
  resolve: (url: string) => void;
  reject: (error: unknown) => void;
}

function setup(extra: { concurrency?: number; maxWaitSec?: number; maxWaits?: number } = {}) {
  const sent: Pending[] = [];
  const queue = new PhotoQueue({
    prepare: async (file) => file,
    send: (file, report, signal) =>
      new Promise<string>((resolve, reject) => {
        sent.push({ file, signal, report, resolve, reject });
      }),
    describe: (e) => (e instanceof ApiError ? `problem:${e.code}` : 'problem'),
    ...extra,
  });
  return { queue, sent };
}

const photo = (name: string): NewPhoto => ({ file: new File(['x'], name, { type: 'image/jpeg' }), url: `blob:${name}`, width: 1600, height: 1000 });
const names = (queue: PhotoQueue) => queue.getSnapshot().items.map((i) => i.file.name);
const states = (queue: PhotoQueue) => queue.getSnapshot().items.map((i) => i.state);
const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
const tooMany = (sec?: number) => new ApiError(429, 'rate_limited', 'Slow down', sec ? { retryAfterSec: sec } : undefined);

beforeEach(() => {
  URL.revokeObjectURL = vi.fn();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('PhotoQueue: sending', () => {
  it('sends at most three photos at a time and starts the next one when one is done', async () => {
    const { queue, sent } = setup();
    queue.add(['a', 'b', 'c', 'd', 'e'].map(photo));
    await flush();
    expect(sent.map((s) => s.file.name)).toEqual(['a', 'b', 'c']);
    expect(states(queue)).toEqual(['sending', 'sending', 'sending', 'waiting', 'waiting']);

    sent[1]!.resolve('/uploads/b');
    await flush();
    expect(sent.map((s) => s.file.name)).toEqual(['a', 'b', 'c', 'd']);
    expect(states(queue)).toEqual(['sending', 'done', 'sending', 'sending', 'waiting']);
    expect(queue.getSnapshot().items[1]).toMatchObject({ remote: '/uploads/b', progress: 1 });
  });

  it('shows how much of a photo has gone, never less than 0 or more than 1', async () => {
    const { queue, sent } = setup();
    queue.add([photo('a')]);
    await flush();
    sent[0]!.report(0.4);
    expect(queue.getSnapshot().items[0]!.progress).toBe(0.4);
    sent[0]!.report(7);
    expect(queue.getSnapshot().items[0]!.progress).toBe(1);
    sent[0]!.report(-3);
    expect(queue.getSnapshot().items[0]!.progress).toBe(0);
  });

  it('keeps the order the person chose, whatever finishes first', async () => {
    const { queue, sent } = setup();
    queue.add(['a', 'b', 'c'].map(photo));
    await flush();
    sent[2]!.resolve('/uploads/c');
    sent[0]!.resolve('/uploads/a');
    sent[1]!.resolve('/uploads/b');
    await flush();
    expect(queue.getSnapshot().items.map((i) => i.remote)).toEqual(['/uploads/a', '/uploads/b', '/uploads/c']);
  });

  it('sends the smaller file, not the original', async () => {
    const small = new File(['s'], 'small.jpg', { type: 'image/jpeg' });
    const sent: File[] = [];
    const queue = new PhotoQueue({
      prepare: async () => small,
      send: async (file) => {
        sent.push(file);
        return '/uploads/x';
      },
      describe: () => '',
    });
    queue.add([photo('big')]);
    await flush();
    expect(sent).toEqual([small]);
  });

  it('sends the original when making it smaller throws', async () => {
    const sent: string[] = [];
    const queue = new PhotoQueue({
      prepare: async () => {
        throw new Error('no canvas');
      },
      send: async (file) => {
        sent.push(file.name);
        return '/uploads/x';
      },
      describe: () => '',
    });
    queue.add([photo('big')]);
    await flush();
    expect(sent).toEqual(['big']);
    expect(states(queue)).toEqual(['done']);
  });
});

describe('PhotoQueue: when something goes wrong', () => {
  it('marks a refused photo as failed with a sentence, and "retry" sends it again', async () => {
    const { queue, sent } = setup();
    queue.add([photo('a')]);
    await flush();
    sent[0]!.reject(new ApiError(422, 'bad_image', 'x'));
    await flush();
    expect(queue.getSnapshot().items[0]).toMatchObject({ state: 'failed', problem: 'problem:bad_image' });

    queue.retry(queue.getSnapshot().items[0]!.id);
    await flush();
    expect(queue.getSnapshot().items[0]).toMatchObject({ state: 'sending', problem: null });
    sent[1]!.resolve('/uploads/a');
    await flush();
    expect(states(queue)).toEqual(['done']);
  });

  it('"retry" does nothing for a photo that is not failed', async () => {
    const { queue, sent } = setup();
    queue.add([photo('a')]);
    await flush();
    queue.retry(queue.getSnapshot().items[0]!.id);
    await flush();
    expect(sent).toHaveLength(1);
  });

  it('waits when the server says "too many" with a time, and then goes on by itself', async () => {
    const { queue, sent } = setup();
    queue.add([photo('a'), photo('b')]);
    await flush();
    sent[0]!.reject(tooMany(20));
    await flush();
    // a waits; b is still being sent; nothing new starts until the time is over
    expect(states(queue)).toEqual(['waiting', 'sending']);
    expect(queue.getSnapshot().waitUntil).not.toBeNull();
    expect(sent).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(19_000);
    expect(sent).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(sent).toHaveLength(3);
    expect(sent[2]!.file.name).toBe('a');
    expect(queue.getSnapshot().waitUntil).toBeNull();
    sent[2]!.resolve('/uploads/a');
    sent[1]!.resolve('/uploads/b');
    await flush();
    expect(states(queue)).toEqual(['done', 'done']);
  });

  it('does not wait for a limit with no short wait (the daily limit): the photo fails', async () => {
    const { queue, sent } = setup();
    queue.add([photo('a')]);
    await flush();
    sent[0]!.reject(tooMany());
    await flush();
    expect(queue.getSnapshot().items[0]).toMatchObject({ state: 'failed', problem: 'problem:rate_limited' });
    expect(queue.getSnapshot().waitUntil).toBeNull();
  });

  it('does not wait for a very long time (ten minutes): the photo fails', async () => {
    const { queue, sent } = setup({ maxWaitSec: 60 });
    queue.add([photo('a')]);
    await flush();
    sent[0]!.reject(tooMany(600));
    await flush();
    expect(states(queue)).toEqual(['failed']);
  });

  it('gives up after waiting three times for the same photo', async () => {
    const { queue, sent } = setup({ maxWaits: 3 });
    queue.add([photo('a')]);
    for (let round = 0; round < 3; round++) {
      await flush();
      sent[round]!.reject(tooMany(5));
      await flush();
      expect(states(queue)).toEqual(['waiting']);
      await vi.advanceTimersByTimeAsync(5_500);
    }
    await flush();
    sent[3]!.reject(tooMany(5));
    await flush();
    expect(states(queue)).toEqual(['failed']);
  });
});

describe('PhotoQueue: the person changes the list', () => {
  it('removing a photo that is being sent cancels it, frees its address and ignores a late answer', async () => {
    const { queue, sent } = setup();
    queue.add([photo('a'), photo('b')]);
    await flush();
    const first = queue.getSnapshot().items[0]!;
    queue.remove(first.id);
    expect(sent[0]!.signal.aborted).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:a');
    expect(names(queue)).toEqual(['b']);
    sent[0]!.resolve('/uploads/late');
    await flush();
    expect(names(queue)).toEqual(['b']);
    expect(queue.getSnapshot().items[0]!.remote).toBeNull();
  });

  it('removing a photo makes room: the next one in the line starts', async () => {
    const { queue, sent } = setup({ concurrency: 1 });
    queue.add(['a', 'b'].map(photo));
    await flush();
    expect(sent).toHaveLength(1);
    queue.remove(queue.getSnapshot().items[0]!.id);
    await flush();
    expect(sent.map((s) => s.file.name)).toEqual(['a', 'b']);
  });

  it('"make first" moves a photo to the front and keeps the others in order', async () => {
    const { queue } = setup();
    queue.add(['a', 'b', 'c', 'd'].map(photo));
    queue.makeFirst(queue.getSnapshot().items[2]!.id);
    expect(names(queue)).toEqual(['c', 'a', 'b', 'd']);
    queue.makeFirst(queue.getSnapshot().items[0]!.id);
    expect(names(queue)).toEqual(['c', 'a', 'b', 'd']);
    queue.makeFirst(9999);
    expect(names(queue)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('closing the screen cancels everything and frees every address; the queue can be used again after that', async () => {
    const { queue, sent } = setup();
    queue.add(['a', 'b'].map(photo));
    await flush();
    queue.dispose();
    expect(sent.every((s) => s.signal.aborted)).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
    expect(queue.getSnapshot()).toEqual({ items: [], waitUntil: null });
    queue.add([photo('c')]);
    await flush();
    expect(states(queue)).toEqual(['sending']);
  });
});

describe('PhotoQueue: waiting for the end', () => {
  it('settled() is ready at once when nothing is being sent', async () => {
    const { queue } = setup();
    await expect(queue.settled()).resolves.toBeUndefined();
  });

  it('settled() waits until every photo is done or failed', async () => {
    const { queue, sent } = setup();
    queue.add(['a', 'b'].map(photo));
    await flush();
    let done = false;
    void queue.settled().then(() => (done = true));
    sent[0]!.resolve('/uploads/a');
    await flush();
    expect(done).toBe(false);
    sent[1]!.reject(new ApiError(422, 'bad_image', 'x'));
    await flush();
    expect(done).toBe(true);
    expect(states(queue)).toEqual(['done', 'failed']);
  });

  it('tells listeners about every change, with a new snapshot each time', async () => {
    const { queue } = setup();
    const listener = vi.fn();
    const stop = queue.subscribe(listener);
    const before = queue.getSnapshot();
    queue.add([photo('a')]);
    expect(listener).toHaveBeenCalled();
    expect(queue.getSnapshot()).not.toBe(before);
    stop();
    const calls = listener.mock.calls.length;
    queue.add([photo('b')]);
    expect(listener.mock.calls.length).toBe(calls);
  });
});
