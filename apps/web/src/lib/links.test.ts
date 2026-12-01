import { describe, expect, it } from 'vitest';
import { MAX_LINK_LENGTH, parseStoryLink, safeHttpsUrl } from './links';

describe('parseStoryLink (the link a person types into a story)', () => {
  it('adds https:// when it is left out', () => {
    expect(parseStoryLink('banglarmokh.example/events/book-fair')).toEqual({
      ok: true,
      url: 'https://banglarmokh.example/events/book-fair',
      host: 'banglarmokh.example',
    });
  });

  it('keeps a port and tidies a bare host', () => {
    expect(parseStoryLink('example.com:8443/x')).toMatchObject({ ok: true, url: 'https://example.com:8443/x', host: 'example.com:8443' });
    expect(parseStoryLink('  example.com  ')).toMatchObject({ ok: true, url: 'https://example.com/' });
  });

  it('says "empty" for nothing', () => {
    expect(parseStoryLink('')).toEqual({ ok: false, problem: 'empty' });
    expect(parseStoryLink('   ')).toEqual({ ok: false, problem: 'empty' });
  });

  it('refuses http:// because it is not private', () => {
    expect(parseStoryLink('http://insecure.example')).toEqual({ ok: false, problem: 'insecure' });
    expect(parseStoryLink('HTTP://INSECURE.EXAMPLE')).toEqual({ ok: false, problem: 'insecure' });
  });

  it.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd', 'ftp://files.example/a', 'vbscript:x'])('refuses the scheme in %s', (input) => {
    expect(parseStoryLink(input)).toMatchObject({ ok: false, problem: 'invalid' });
  });

  it('refuses a user name or password inside the address (a classic phishing trick)', () => {
    expect(parseStoryLink('https://bank.example@evil.example/login')).toMatchObject({ ok: false, problem: 'invalid' });
    expect(parseStoryLink('https://user:pass@example.com')).toMatchObject({ ok: false, problem: 'invalid' });
  });

  it('refuses a name without a dot (like "localhost" or an office server)', () => {
    expect(parseStoryLink('https://localhost')).toMatchObject({ ok: false, problem: 'invalid' });
    expect(parseStoryLink('intranet')).toMatchObject({ ok: false, problem: 'invalid' });
  });

  it('refuses a link that is too long, also after it is cleaned up for sending', () => {
    expect(parseStoryLink(`example.com/${'a'.repeat(MAX_LINK_LENGTH)}`)).toMatchObject({ ok: false, problem: 'invalid' });
    // 60 Bangla letters are short to type but grow to about 540 characters once they are encoded.
    const encoded = `example.com/${'ক'.repeat(60)}`;
    expect(encoded.length).toBeLessThan(MAX_LINK_LENGTH);
    expect(parseStoryLink(encoded)).toMatchObject({ ok: false, problem: 'invalid' });
  });

  it('shows look-alike letters in their technical form so people can spot a fake', () => {
    const result = parseStoryLink('https://аpple.com'); // the first letter is Cyrillic
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.host.startsWith('xn--')).toBe(true);
  });
});

describe('safeHttpsUrl (an address that came from the server)', () => {
  it('lets a plain https address through', () => {
    expect(safeHttpsUrl('https://example.com/a?b=1')).toEqual({ href: 'https://example.com/a?b=1', host: 'example.com' });
  });

  it.each(['http://example.com', 'javascript:alert(1)', 'data:text/html,x', 'https://user:pass@example.com', 'not a url', ''])('returns null for %s', (input) => {
    expect(safeHttpsUrl(input)).toBeNull();
  });
});
