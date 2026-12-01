import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiBase, http, mediaSrc, tokens } from './http';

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
});
