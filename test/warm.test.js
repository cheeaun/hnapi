import { describe, expect, it } from 'vitest';
import { warmCache } from '../src/warm.js';

describe('warmCache', () => {
  it('warms feed pages first, then item trees from the configured feeds', async () => {
    const requests = [];
    const ctx = {
      exports: {
        Api: {
          fetch: async (request) => {
            requests.push(request);
            const path = new URL(request.url).pathname;
            if (path === '/feed/news') {
              return new Response('[{"id":1},{"id":2}]', { status: 200 });
            }
            if (path === '/feed/news/2') {
              return new Response('[{"id":2},{"id":3}]', { status: 200 });
            }
            if (path.startsWith('/feed/')) {
              return new Response('[]', { status: 200 });
            }
            return new Response('{}', { status: 200 });
          },
        },
      },
    };

    await warmCache(ctx);

    expect(requests.map((r) => new URL(r.url).pathname)).toEqual([
      '/feed/news',
      '/feed/news/2',
      '/feed/newest',
      '/feed/newest/2',
      '/feed/show',
      '/feed/show/2',
      '/feed/ask',
      '/feed/ask/2',
      '/feed/jobs',
      '/feed/jobs/2',
      '/feed/best',
      '/feed/best/2',
      '/scrape/shownew',
      '/scrape/active',
      '/scrape/noobstories',
      '/scrape/newcomments',
      '/item/1',
      '/item/2',
      '/item/3',
    ]);
    expect(requests.every((r) => r.method === 'GET')).toBe(true);
    expect(requests.every((r) => new URL(r.url).hostname === 'hnapi.internal')).toBe(true);
    expect(requests.every((r) => new URL(r.url).search === '')).toBe(true);
  });

  it('throws when the inner entrypoint returns an error status', async () => {
    const ctx = {
      exports: {
        Api: {
          fetch: async () => new Response('nope', { status: 500 }),
        },
      },
    };

    await expect(warmCache(ctx)).rejects.toThrow('Warm request failed: /feed/news (500)');
  });
});
