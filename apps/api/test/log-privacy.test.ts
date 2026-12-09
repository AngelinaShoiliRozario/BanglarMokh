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
});
