/**
 * Safe handling of the one link a story can carry.
 * The same rules run on the server (a full https address, no user name or password, a real host name),
 * so a link that passes here is also accepted there, and a link that fails here is never sent.
 */

export const MAX_LINK_LENGTH = 300;

export type LinkProblem = 'empty' | 'insecure' | 'invalid';

export type LinkResult = { ok: true; url: string; host: string } | { ok: false; problem: LinkProblem };

/** Reads what a person typed: "banglarmokh.example/page" becomes "https://banglarmokh.example/page". */
export function parseStoryLink(input: string): LinkResult {
  const text = input.trim();
  if (!text) return { ok: false, problem: 'empty' };
  if (/^http:\/\//i.test(text)) return { ok: false, problem: 'insecure' };
  // Anything that already has a scheme (javascript:, data:, ftp: ...) is judged as it is and refused below.
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/]*:\d+(\/|$)/.test(text);
  const full = hasScheme ? text : `https://${text}`;
  if (full.length > MAX_LINK_LENGTH) return { ok: false, problem: 'invalid' };
  try {
    const u = new URL(full);
    if (u.protocol !== 'https:') return { ok: false, problem: u.protocol === 'http:' ? 'insecure' : 'invalid' };
    if (u.username || u.password || !u.hostname.includes('.')) return { ok: false, problem: 'invalid' };
    // The cleaned-up address is what gets sent, and it can be longer than what was typed (for example non-Latin letters).
    const clean = u.toString();
    if (clean.length > MAX_LINK_LENGTH) return { ok: false, problem: 'invalid' };
    return { ok: true, url: clean, host: u.host };
  } catch {
    return { ok: false, problem: 'invalid' };
  }
}

/**
 * Checks an address that came from the server before it is turned into a clickable link.
 * Only a full https address is ever allowed to become an <a href>, whatever the server sent.
 */
export function safeHttpsUrl(url: string): { href: string; host: string } | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    // u.host is the technical form (look-alike letters show as "xn--..."), so people can spot fake addresses.
    return { href: u.toString(), host: u.host };
  } catch {
    return null;
  }
}
