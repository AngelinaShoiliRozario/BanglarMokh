import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiBase, http, mediaSrc, refreshAccessToken, tokens } from './http';

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const errorBody = (code: string, message = 'No') => ({ error: { code, message } });
const isRefresh = (url: unknown) => String(url).endsWith('/auth/refresh');

const HASH = '0123456789abcdef0123456789abcdef';

describe('mediaSrc (only our own upload paths may become a picture or a video address)', () => {
  it('accepts an upload path', () => {
    expect(mediaSrc(`/uploads/${HASH}.webp`)).toBe(`/uploads/${HASH}.webp`);
    expect(mediaSrc(`/uploads/${HASH}.mp4`)).toBe(`/uploads/${HASH}.mp4`);
  });

  it.each([
    ['nothing', null],
    ['undefined', undefined],
    ['empty', ''],
    ['another site', `https://evil.example/uploads/${HASH}.png`],
    ['a protocol-relative address', `//evil.example/uploads/${HASH}.png`],
    ['javascript:', 'javascript:alert(1)'],
    ['a data: address', 'data:image/svg+xml,<svg onload=alert(1)>'],
    ['a path that climbs up', '/uploads/../../etc/passwd'],
    ['an SVG file', `/uploads/${HASH}.svg`],
    ['a short name', '/uploads/abc.png'],
    ['upper case letters', `/uploads/${HASH.toUpperCase()}.png`],
    ['a query string', `/uploads/${HASH}.png?x=1`],
    ['a line break at the end', `/uploads/${HASH}.png\n`],
    ['a relative path', `uploads/${HASH}.png`],
  ])('refuses %s', (_name, value) => {
    expect(mediaSrc(value)).toBeNull();
  });
});

describe('http client', () => {
  const fetchMock = vi.fn();
  const headersOf = (call: number) => (fetchMock.mock.calls[call]?.[1] as RequestInit).headers as Record<string, string>;
  const initOf = (call: number) => fetchMock.mock.calls[call]?.[1] as RequestInit;

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    tokens.set('old-token');
    tokens.onSessionLost(null);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    tokens.set(null);
    tokens.onSessionLost(null);
  });

  it('talks to /v1', () => {
    expect(apiBase).toBe('/v1');
  });

  it('sends the token, and only sends cookies to the /auth routes', async () => {
    fetchMock.mockImplementation(async () => json(200, { ok: true }));
    await http.get('/feed');
    await http.post('/auth/logout');
    expect(headersOf(0).Authorization).toBe('Bearer old-token');
    expect(initOf(0).credentials).toBe('same-origin');
    expect(initOf(1).credentials).toBe('include');
  });

  it('skips empty values in the query', async () => {
    fetchMock.mockResolvedValue(json(200, {}));
    await http.get('/feed', { query: { a: 1, b: '', c: undefined, d: null, e: false } });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/feed?a=1&e=false');
  });

  it('sends JSON with a content type, and leaves the content type of a file upload to the browser', async () => {
    fetchMock.mockImplementation(async () => json(200, {}));
    await http.post('/posts', { text: 'hi' });
    const form = new FormData();
    form.set('file', new Blob(['x']), 'a.png');
    await http.upload('/uploads', form);
    expect(headersOf(0)['Content-Type']).toBe('application/json');
    expect(initOf(0).body).toBe('{"text":"hi"}');
    expect(headersOf(1)['Content-Type']).toBeUndefined();
    expect(initOf(1).body).toBe(form);
  });

  it('gives undefined for "204 No Content"', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(http.delete('/posts/1')).resolves.toBeUndefined();
  });

  it('turns an error answer into an ApiError with the code the server sent', async () => {
    fetchMock.mockResolvedValue(json(400, { error: { code: 'sensitive_data', message: 'Remove the number', details: { field: 'text' } } }));
    const error = await http.post('/posts', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'sensitive_data', message: 'Remove the number', details: { field: 'text' } });
  });

  it('makes a code up when the error answer is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 502 }));
    await expect(http.get('/feed')).rejects.toMatchObject({ status: 502, code: 'http_502' });
  });

  it('says "network" when the server cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const error = await http.get('/feed').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).isNetwork).toBe(true);
  });

  describe('when the login token has expired (401)', () => {
    it('many requests share ONE refresh call, then each one is repeated with the new token', async () => {
      fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
        if (isRefresh(url)) {
          await new Promise((r) => setTimeout(r, 20)); // all three 401 answers arrive while this is running
          return json(200, { accessToken: 'new-token' });
        }
        const auth = (init.headers as Record<string, string>).Authorization;
        return auth === 'Bearer new-token' ? json(200, { path: url }) : json(401, errorBody('unauthorized'));
      });

      const results = await Promise.all([http.get('/a'), http.get('/b'), http.get('/c')]);

      expect(results).toEqual([{ path: '/v1/a' }, { path: '/v1/b' }, { path: '/v1/c' }]);
      expect(fetchMock.mock.calls.filter(([url]) => isRefresh(url))).toHaveLength(1);
      expect(tokens.get()).toBe('new-token');
    });

    it('tells the app once that the login is over when the refresh is refused', async () => {
      const lost = vi.fn();
      tokens.onSessionLost(lost);
      fetchMock.mockImplementation(async () => json(401, errorBody('unauthorized')));

      await expect(http.get('/me')).rejects.toMatchObject({ status: 401 });

      expect(lost).toHaveBeenCalledTimes(1);
      expect(tokens.get()).toBeNull();
    });

    it('does NOT log anybody out when the server only has a hiccup during the refresh', async () => {
      const lost = vi.fn();
      tokens.onSessionLost(lost);
      fetchMock.mockImplementation(async (url: string) => (isRefresh(url) ? json(500) : json(401, errorBody('unauthorized'))));

      await expect(http.get('/me')).rejects.toMatchObject({ status: 0, code: 'network' });

      expect(lost).not.toHaveBeenCalled();
      expect(tokens.get()).toBe('old-token');
    });

    it('never sends the token or tries a refresh for the login routes', async () => {
      fetchMock.mockResolvedValue(json(401, errorBody('invalid_code', 'Wrong code')));

      await expect(http.post('/auth/otp/verify', { code: '0000' }, { auth: false })).rejects.toMatchObject({ code: 'invalid_code', status: 401 });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(headersOf(0).Authorization).toBeUndefined();
    });
  });

  describe('one tab at a time renews the login (Web Locks)', () => {
    const setLocks = (value: unknown) => Object.defineProperty(navigator, 'locks', { value, configurable: true });
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'locks');
    });

    /** A stand-in for the browser's lock manager: whoever asks first goes first, the others wait their turn. */
    function fakeLocks() {
      let tail: Promise<unknown> = Promise.resolve();
      const names: string[] = [];
      return {
        names,
        request: (name: string, job: () => Promise<unknown>) => {
          names.push(name);
          const run = tail.then(() => job());
          tail = run.catch(() => undefined);
          return run;
        },
      };
    }

    it('two tabs that renew at the same moment go one after the other, so the second tab shows the NEW cookie, not the used one', async () => {
      const locks = fakeLocks();
      setLocks(locks);
      let cookie = 'token-0'; // the cookie jar that all tabs of the browser share
      const shown: string[] = [];
      fetchMock.mockImplementation(async (url: string) => {
        if (!isRefresh(url)) return json(200, {});
        shown.push(cookie); // what the browser sends along with this request
        await new Promise((r) => setTimeout(r, 15)); // the server takes a moment, then answers with a new cookie
        cookie = `token-${shown.length}`;
        return json(200, { accessToken: `access-${shown.length}` });
      });

      const tabA = await import('./http');
      vi.resetModules();
      const tabB = await import('./http'); // a second copy of the app, like a second tab

      const [a, b] = await Promise.all([tabA.refreshAccessToken(), tabB.refreshAccessToken()]);

      expect([a, b]).toEqual(['ok', 'ok']);
      expect(shown).toEqual(['token-0', 'token-1']); // without the lock both would show token-0, and the second would be refused
      expect(locks.names).toEqual(['banglarmokh-refresh', 'banglarmokh-refresh']);
    });

    it('goes on alone when the browser has no lock manager', async () => {
      fetchMock.mockResolvedValue(json(200, { accessToken: 'fresh' }));
      await expect(refreshAccessToken()).resolves.toBe('ok');
      expect(tokens.get()).toBe('fresh');
    });

    it('goes on without the lock when the browser refuses to give one (for example a locked-down page)', async () => {
      setLocks({ request: () => Promise.reject(new DOMException('not allowed', 'SecurityError')) });
      fetchMock.mockResolvedValue(json(200, { accessToken: 'fresh-2' }));
      await expect(refreshAccessToken()).resolves.toBe('ok');
      expect(tokens.get()).toBe('fresh-2');
      expect(fetchMock).toHaveBeenCalledTimes(1); // asked once, not twice
    });

    it('still says "denied" when the server refuses the cookie, and "offline" when it only has a hiccup', async () => {
      setLocks(fakeLocks());
      fetchMock.mockResolvedValueOnce(json(401, errorBody('unauthorized')));
      await expect(refreshAccessToken()).resolves.toBe('denied');
      fetchMock.mockResolvedValueOnce(json(429, errorBody('rate_limited')));
      await expect(refreshAccessToken()).resolves.toBe('offline');
    });
  });
});

describe('uploads with progress (XMLHttpRequest)', () => {
  /** A stand-in for the browser's XMLHttpRequest that lets the test decide what the server answers. */
  class FakeXhr {
    static last: FakeXhr | null = null;
    static answer: { status: number; text: string; type?: string } | 'network' | 'timeout' = { status: 201, text: '{"url":"/uploads/a.webp"}' };
    headers: Record<string, string> = {};
    method = '';
    url = '';
    timeout = 0;
    status = 0;
    responseText = '';
    body: unknown = null;
    aborted = false;
    upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    ontimeout: (() => void) | null = null;
    onabort: (() => void) | null = null;
    constructor() {
      FakeXhr.last = this;
    }
    open(method: string, url: string) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(name: string, value: string) {
      this.headers[name] = value;
    }
    getResponseHeader() {
      return FakeXhr.answer !== 'network' && FakeXhr.answer !== 'timeout' ? (FakeXhr.answer.type ?? 'application/json') : null;
    }
    abort() {
      this.aborted = true;
      queueMicrotask(() => this.onabort?.());
    }
    send(body: unknown) {
      this.body = body;
      queueMicrotask(() => {
        if (this.aborted) return; // a cancelled request never completes, like in a real browser
        this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
        this.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
        const a = FakeXhr.answer;
        if (a === 'network') return this.onerror?.();
        if (a === 'timeout') return this.ontimeout?.();
        this.status = a.status;
        this.responseText = a.text;
        this.onload?.();
      });
    }
  }
  const fetchMock = vi.fn();
  const form = () => {
    const f = new FormData();
    f.append('file', new Blob(['x']), 'a.jpg');
    return f;
  };

  beforeEach(() => {
    FakeXhr.last = null;
    FakeXhr.answer = { status: 201, text: '{"url":"/uploads/a.webp"}' };
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    tokens.set('old-token');
    tokens.onSessionLost(null);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    tokens.set(null);
    tokens.onSessionLost(null);
  });

  it('reports how much has gone, sends the token, and returns the answer', async () => {
    const seen: number[] = [];
    const result = await http.upload<{ url: string }>('/uploads', form(), { query: { kind: 'image' }, onUploadProgress: (f) => seen.push(f), timeoutMs: 90_000 });
    expect(result).toEqual({ url: '/uploads/a.webp' });
    expect(seen).toEqual([0.5, 1]);
    expect(FakeXhr.last?.method).toBe('POST');
    expect(FakeXhr.last?.url).toBe('/v1/uploads?kind=image');
    expect(FakeXhr.last?.headers.Authorization).toBe('Bearer old-token');
    expect(FakeXhr.last?.timeout).toBe(90_000);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('without a progress function the normal fetch is used', async () => {
    fetchMock.mockImplementation(async () => json(201, { url: '/uploads/b.webp' }));
    await http.upload('/uploads', form(), { query: { kind: 'image' } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(FakeXhr.last).toBeNull();
  });

  it('turns a refusal into an ApiError with its code and details (so the screen can wait when the server says "too many")', async () => {
    FakeXhr.answer = { status: 429, text: JSON.stringify({ error: { code: 'rate_limited', message: 'Slow down', details: { retryAfterSec: 20 } } }) };
    const error = await http.upload('/uploads', form(), { onUploadProgress: () => {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'rate_limited', details: { retryAfterSec: 20 } });
  });

  it('a network failure or a time-out is "network"', async () => {
    FakeXhr.answer = 'network';
    await expect(http.upload('/uploads', form(), { onUploadProgress: () => {} })).rejects.toMatchObject({ status: 0, code: 'network' });
    FakeXhr.answer = 'timeout';
    await expect(http.upload('/uploads', form(), { onUploadProgress: () => {} })).rejects.toMatchObject({ status: 0, code: 'network' });
  });

  it('cancelling stops the request and throws an AbortError, not a network error', async () => {
    const controller = new AbortController();
    const pending = http.upload('/uploads', form(), { onUploadProgress: () => {}, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeXhr.last?.aborted).toBe(true);
    // Already cancelled before it starts: nothing is sent at all.
    FakeXhr.last = null;
    await expect(http.upload('/uploads', form(), { onUploadProgress: () => {}, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeXhr.last).toBeNull();
  });

  it('renews the login once on 401 and sends the file again with the new token', async () => {
    let calls = 0;
    FakeXhr.answer = { status: 401, text: JSON.stringify(errorBody('unauthorized')) };
    const original = FakeXhr.prototype.send;
    FakeXhr.prototype.send = function (this: FakeXhr, body: unknown) {
      calls += 1;
      if (calls === 2) FakeXhr.answer = { status: 201, text: '{"url":"/uploads/c.webp"}' };
      return original.call(this, body);
    };
    fetchMock.mockImplementation(async (url: unknown) => (isRefresh(url) ? json(200, { accessToken: 'new-token' }) : json(500)));
    try {
      const result = await http.upload<{ url: string }>('/uploads', form(), { onUploadProgress: () => {} });
      expect(result.url).toBe('/uploads/c.webp');
      expect(calls).toBe(2);
      expect(FakeXhr.last?.headers.Authorization).toBe('Bearer new-token');
    } finally {
      FakeXhr.prototype.send = original;
    }
  });
});
