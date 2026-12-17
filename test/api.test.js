import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { handleApi } from '../src/api.js';
import { fixture, fixtureJson, mockHnFetch } from './helpers.js';

const NOW = new Date('2026-12-17T03:00:00Z');
const NOW_EPOCH = Math.floor(NOW.getTime() / 1000);

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.useRealTimers();
});

describe('handleApi', () => {
  it('matches the expected /item/1 response byte-for-byte', async () => {
    const rawItems = fixtureJson('item1.raw.json');
    vi.stubGlobal('fetch', mockHnFetch({ items: rawItems }));

    const response = await handleApi(new Request('https://hnapi.internal/item/1'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('cache-control')).toContain('public, max-age=900, s-maxage=450');
    expect(await response.text()).toBe(fixture('item1.expected.json'));
  });

  it('returns the error payload for a missing item', async () => {
    vi.stubGlobal('fetch', mockHnFetch({ items: {} }));

    const response = await handleApi(new Request('https://hnapi.internal/item/999999999999'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('public, max-age=900');
    expect(await response.text()).toBe('{"error":"Item 999999999999 not found"}');
  });

  it('formats feeds and slices pages', async () => {
    const items = {
      7: {
        id: 7,
        type: 'story',
        title: 'Ask HN: Test &amp; more',
        score: 10,
        by: 'u',
        time: NOW_EPOCH - 3600,
        descendants: 3,
      },
      8: {
        id: 8,
        type: 'job',
        title: 'Job',
        url: 'https://www.foo.com/x',
        score: 5,
        by: 'x',
        time: NOW_EPOCH - 7200,
      },
    };
    vi.stubGlobal('fetch', mockHnFetch({ items, topstories: [7, 8] }));

    const response = await handleApi(new Request('https://hnapi.internal/feed/news'));
    const body = await response.text();
    expect(JSON.parse(body)).toHaveLength(2);
    expect(body.startsWith('[{"id":7,"title":"Ask HN: Test & more"')).toBe(true);
    expect(body).toContain('"type":"ask","url":"item?id=7"');
    expect(body).toContain('"points":null,"user":null');

    const page2Items = {};
    const ids = [];
    for (let id = 1; id <= 31; id++) {
      ids.push(id);
      page2Items[String(id)] = { id, type: 'story', title: 'Story ' + id, score: 1, by: 'u', time: NOW_EPOCH - 60 };
    }
    vi.stubGlobal('fetch', mockHnFetch({ items: page2Items, topstories: ids }));
    const page2 = await handleApi(new Request('https://hnapi.internal/feed/news/2'));
    const page2Body = await page2.text();
    expect(JSON.parse(page2Body)).toHaveLength(1);
    expect(JSON.parse(page2Body)[0].id).toBe(31);
  });

  it('returns upstream errors without caching them', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('upstream exploded', { status: 500 }))
    );

    const response = await handleApi(new Request('https://hnapi.internal/feed/news'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('{"error":"Hacker News API request failed (500)"}');
  });

  it('caches upstream item fetches with a short TTL', async () => {
    const calls = [];
    vi.stubGlobal('fetch', async (input, init) => {
      calls.push({ url: String(input), cf: init?.cf });
      return new Response(JSON.stringify({ id: 1, type: 'story', title: 'x', score: 1, by: 'u', time: 1 }), {
        status: 200,
      });
    });

    await handleApi(new Request('https://hnapi.internal/item/1'));
    expect(calls[0].cf).toEqual({ cacheTtl: 60, cacheEverything: true });
  });
});
