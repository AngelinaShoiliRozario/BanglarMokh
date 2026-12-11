import { mediaUrlRegex } from '@banglarmokh/contracts/constants';
import type { ErrorBody, RefreshResponse } from '@banglarmokh/contracts';

/**
 * The only file that talks to the network.
 *
 * Security rules kept here:
 *  - The access token lives in this variable only. It is never written to localStorage,
 *    sessionStorage, a cookie or the URL, so a script cannot copy it from storage.
 *  - The long-lived refresh token is an httpOnly cookie. JavaScript never sees it.
 *  - Many requests that hit "401" at the same moment share ONE refresh call (single flight).
 *  - Every request has a time limit.
 */

const ORIGIN = (import.meta.env.VITE_API_ORIGIN ?? '').replace(/\/$/, '');
const BASE = `${ORIGIN}/v1`;
const TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  /** true when the server could not be reached at all (offline, DNS, timeout). */
  get isNetwork(): boolean {
    return this.status === 0;
  }
}

/* ---------------- token (memory only) ---------------- */

let accessToken: string | null = null;
let sessionLostHandler: (() => void) | null = null;

export const tokens = {
  get: (): string | null => accessToken,
  set: (value: string | null): void => {
    accessToken = value;
  },
  /** Called once when the server says the login is really over (refresh refused). */
  onSessionLost: (fn: (() => void) | null): void => {
    sessionLostHandler = fn;
  },
};

export type RefreshOutcome = 'ok' | 'denied' | 'offline';
let refreshInFlight: Promise<RefreshOutcome> | null = null;

/**
 * All tabs of one browser share ONE login cookie, and a refresh token works only once. If two tabs renewed at the same moment
 * (for example when a browser opens its old tabs again), the second one would show a token that was just used and be refused,
 * and the person would have to log in again. So one tab at a time renews the login (Web Locks API, in every current browser).
 * Where it is missing, or cannot be asked for, the tab goes on alone, exactly as before.
 */
async function withRefreshLock<T>(job: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return job();
  let started = false;
  try {
    return await locks.request('banglarmokh-refresh', () => {
      started = true;
      return job();
    });
  } catch (error) {
    if (started) throw error; // the job itself failed: never run it twice
    return job();
  }
}

/** Asks the server for a new access token using the httpOnly cookie. Safe to call many times at once. */
export function refreshAccessToken(): Promise<RefreshOutcome> {
  if (!refreshInFlight) {
    refreshInFlight = withRefreshLock(async (): Promise<RefreshOutcome> => {
      try {
        const res = await fetch(`${BASE}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (res.ok) {
          const data = (await res.json()) as RefreshResponse;
          accessToken = data.accessToken;
          return 'ok';
        }
        if (res.status === 401 || res.status === 403) {
          accessToken = null;
          return 'denied';
        }
        // 429 or 5xx: a server hiccup must not log anybody out.
        return 'offline';
      } catch {
        return 'offline';
      }
    }).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/* ---------------- requests ---------------- */

type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  query?: Record<string, QueryValue>;
  body?: unknown;
  form?: FormData;
  signal?: AbortSignal;
  /** false = no token and no refresh attempt (login routes). */
  auth?: boolean;
  /**
   * Called while a file is being sent, with a number from 0 to 1. Setting it sends the request with XMLHttpRequest, because fetch
   * cannot tell how much of a file has gone. Only for uploads.
   */
  onUploadProgress?: (fraction: number) => void;
  /** Time limit of this request in milliseconds. Uploads need more than the usual 20 seconds on a weak phone network. */
  timeoutMs?: number;
  /**
   * Use this token instead of the login of the person (the staff screen has a separate token). The login is never renewed for
   * such a request: a 401 only means that this token is over.
   */
  bearer?: string;
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = `${BASE}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

function withTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/**
 * Sends a file with XMLHttpRequest so the screen can show how much has gone. The answer is turned into a normal Response,
 * so everything after this (token renewal, error mapping) is the same code as for fetch.
 */
function sendWithProgress(method: string, path: string, opts: RequestOptions, token: string | null): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    const signal = opts.signal;
    const aborted = () => new DOMException('The request was cancelled', 'AbortError');
    if (signal?.aborted) {
      reject(aborted());
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open(method, buildUrl(path, opts.query));
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.timeout = opts.timeoutMs ?? TIMEOUT_MS;
    const stop = () => xhr.abort();
    signal?.addEventListener('abort', stop, { once: true });
    const done = () => signal?.removeEventListener('abort', stop);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) opts.onUploadProgress?.(Math.min(1, event.loaded / event.total));
    };
    xhr.onload = () => {
      done();
      const status = xhr.status;
      const noBody = status === 204 || status === 205 || status === 304;
      resolve(new Response(noBody ? null : xhr.responseText, { status, headers: { 'Content-Type': xhr.getResponseHeader('Content-Type') ?? 'application/json' } }));
    };
    xhr.onerror = () => {
      done();
      reject(new ApiError(0, 'network', 'Could not reach the server'));
    };
    xhr.ontimeout = xhr.onerror;
    xhr.onabort = () => {
      done();
      reject(signal?.aborted ? aborted() : new ApiError(0, 'network', 'Could not reach the server'));
    };
    xhr.send(opts.form ?? null);
  });
}

async function send(method: string, path: string, opts: RequestOptions, token: string | null): Promise<Response> {
  if (opts.form && opts.onUploadProgress) return sendWithProgress(method, path, opts, token);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.form) {
    body = opts.form; // the browser adds the multipart boundary itself
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  try {
    return await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      body,
      // Cookies are needed only for the /auth routes; every other call uses the bearer token.
      credentials: path.startsWith('/auth/') ? 'include' : 'same-origin',
      signal: withTimeout(opts.signal),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError' && opts.signal?.aborted) throw error;
    throw new ApiError(0, 'network', 'Could not reach the server');
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function toApiError(status: number, data: unknown): ApiError {
  const body = data as Partial<ErrorBody> | undefined;
  const err = body?.error;
  if (err && typeof err.code === 'string') {
    return new ApiError(status, err.code, typeof err.message === 'string' ? err.message : 'Request failed', err.details);
  }
  return new ApiError(status, `http_${status}`, 'Request failed');
}

/** One call with the token handling (and the single renewal of the login on a 401). The caller reads the body. */
async function rawRequest(method: string, path: string, opts: RequestOptions): Promise<Response> {
  const useAuth = opts.auth !== false;
  const ownToken = opts.bearer !== undefined;
  let res = await send(method, path, opts, ownToken ? (opts.bearer as string) : useAuth ? accessToken : null);

  if (res.status === 401 && useAuth && !ownToken) {
    const outcome = await refreshAccessToken();
    if (outcome === 'ok') {
      res = await send(method, path, opts, accessToken);
    } else if (outcome === 'denied') {
      sessionLostHandler?.();
    } else {
      throw new ApiError(0, 'network', 'Could not reach the server');
    }
  }
  return res;
}

export async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await rawRequest(method, path, opts);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? parseJson(text) : undefined;
  if (!res.ok) throw toApiError(res.status, data);
  return data as T;
}

/**
 * A file that needs the login (a marked copy of a paper): the bytes come back as a Blob. The screen turns it into an address
 * with URL.createObjectURL and lets go of it (URL.revokeObjectURL) when the picture is closed.
 */
export async function requestBlob(path: string, opts: RequestOptions = {}): Promise<Blob> {
  const res = await rawRequest('GET', path, opts);
  if (!res.ok) {
    const text = await res.text();
    throw toApiError(res.status, text ? parseJson(text) : undefined);
  }
  return res.blob();
}

export const http = {
  get: <T>(path: string, opts?: RequestOptions) => request<T>('GET', path, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, { ...opts, body }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PUT', path, { ...opts, body }),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PATCH', path, { ...opts, body }),
  delete: <T>(path: string, opts?: RequestOptions) => request<T>('DELETE', path, opts),
  blob: (path: string, opts?: RequestOptions) => requestBlob(path, opts),
  upload: <T>(path: string, form: FormData, opts?: RequestOptions) => request<T>('POST', path, { ...opts, form }),
};

/* ---------------- media ---------------- */

/**
 * Turns "/uploads/<name>" from the API into an address the browser can load.
 * Anything that does not look exactly like one of OUR upload paths is refused (returns null),
 * so a hostile value can never become an image, video or script address.
 */
export function mediaSrc(url: string | null | undefined): string | null {
  if (!url || !mediaUrlRegex.test(url)) return null;
  return `${ORIGIN}${url}`;
}

/** Test helper: lets tests inspect the base address. */
export const apiBase = BASE;
