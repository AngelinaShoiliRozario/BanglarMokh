import { describe, expect, it } from 'vitest';
import { requestForLog } from '../src/lib/log.js';

describe('the request log', () => {
  it('keeps the path and cuts the query string, so search words never reach a log', () => {
    const line = requestForLog({ method: 'GET', url: '/v1/search/top?q=residence%20card&city=Lisbon', ip: '203.0.113.7' });
    expect(line).toEqual({ method: 'GET', url: '/v1/search/top', remoteAddress: '203.0.113.7' });
    expect(JSON.stringify(line)).not.toMatch(/residence|card|Lisbon/);
  });

  it('cuts a tag search the same way (the "#" word is only in the query)', () => {
    expect(requestForLog({ method: 'GET', url: '/v1/search/posts?q=%23nif&limit=20', ip: '::1' }).url).toBe('/v1/search/posts');
    expect(requestForLog({ method: 'GET', url: '/v1/tags/suggest?q=ro', ip: '::1' }).url).toBe('/v1/tags/suggest');
    expect(requestForLog({ method: 'GET', url: '/v1/tags/lookup?name=room', ip: '::1' }).url).toBe('/v1/tags/lookup');
  });

  it('leaves a path with no query as it is', () => {
    expect(requestForLog({ method: 'POST', url: '/v1/posts', ip: '::1' }).url).toBe('/v1/posts');
  });

  it('hides the secret of a reference link and of the short link to a marked copy', () => {
    const secret = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345';
    const ref = requestForLog({ method: 'POST', url: `/v1/public/references/${secret}`, ip: '::1' });
    const view = requestForLog({ method: 'GET', url: `/v1/companies/mine/private-view/${secret}`, ip: '::1' });
    expect(ref.url).toBe('/v1/public/references/[secret]');
    expect(view.url).toBe('/v1/companies/mine/private-view/[secret]');
    expect(JSON.stringify([ref, view])).not.toContain(secret);
    expect(requestForLog({ method: 'POST', url: '/v1/companies/mine/shares/018f0000-0000-7000-8000-000000000001/view', ip: '::1' }).url).toBe('/v1/companies/mine/shares/018f0000-0000-7000-8000-000000000001/view');
  });

  it('hides the secret of a private CV link and of a QR page, so a log cannot open anybody\'s CV', () => {
    const secret = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345';
    const cv = requestForLog({ method: 'GET', url: `/v1/public/cv/${secret}`, ip: '::1' });
    expect(cv.url).toBe('/v1/public/cv/[secret]');
    expect(requestForLog({ method: 'GET', url: `/v1/public/trust/${secret}?x=1`, ip: '::1' }).url).toBe('/v1/public/trust/[secret]');
    expect(JSON.stringify(cv)).not.toContain(secret);
    // Other paths are not touched.
    expect(requestForLog({ method: 'GET', url: '/v1/me/cv-links', ip: '::1' }).url).toBe('/v1/me/cv-links');
  });
});
