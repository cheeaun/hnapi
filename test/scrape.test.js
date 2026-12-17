import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleApi } from '../src/api.js';
import { handleGateway } from '../src/gateway.js';
import { parseNewComments, parseStories } from '../src/scrape.js';
import { fixture, fixtureJson } from './helpers.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parseStories', () => {
  it('matches the legacy scraper output for shownew', () => {
    expect(parseStories(fixture('shownew.html'))).toEqual(fixtureJson('shownew.expected.json'));
  });

  it('handles asks, jobs and missing domains', () => {
    const html = `<table>
      <tr class="athing submission" id="10"><td class="votelinks"><a id="up_10" href="vote"></a></td>
        <td class="title"><span class="titleline"><a href="item?id=10">Ask HN: Tom &amp; Jerry&#x27;s</a></span></td></tr>
      <tr><td class="subtext"><span class="score" id="score_10">3 points</span> by <a href="user?id=alice">alice</a>
        <a href="item?id=10">2 hours ago</a> | <a href="item?id=10">5 comments</a></td></tr>
      <tr class="athing submission" id="11"><td class="votelinks"><a id="up_11" href="vote"></a></td>
        <td class="title"><span class="titleline"><a href="https://www.acme.com/jobs/130698">Acme is hiring</a>
        <span class="sitebit comhead"> (<a href="from?site=acme.com">acme.com</a>)</span></span></td></tr>
      <tr><td class="subtext"><span class="age"><a href="item?id=11">14 hours ago</a></span></td></tr>
    </table>`;

    expect(parseStories(html)).toEqual([
      {
        id: '10',
        title: "Ask HN: Tom & Jerry's",
        url: 'item?id=10',
        domain: null,
        points: 3,
        user: 'alice',
        time_ago: '2 hours ago',
        comments_count: 5,
        type: 'ask',
      },
      {
        id: '130698',
        title: 'Acme is hiring',
        url: 'https://www.acme.com/jobs/130698',
        domain: 'acme.com',
        points: null,
        user: null,
        time_ago: '14 hours ago',
        comments_count: 0,
        type: 'job',
      },
    ]);
  });

  it('rejects non-HTML content', () => {
    expect(() => parseStories('Not HTML content')).toThrow('Not HTML content');
  });
});

describe('parseNewComments', () => {
  it('matches the legacy scraper output for newcomments', () => {
    expect(parseNewComments(fixture('newcomments.html'))).toEqual(fixtureJson('newcomments.expected.json'));
  });

  it('nests comments and handles deleted comments and reply links', () => {
    const html = `<table id="bigbox">
      <tr><td class="ind"></td><td><div class="comhead"><a href="user?id=a">a</a> <span class="age"><a href="item?id=1">1 hour ago</a></span></div>
        <div class="comment"><div class="commtext c00">first</div><div class="reply"><a href="reply?id=1">reply</a></div></div></td></tr>
      <tr><td><img src="s.gif" width="40"></td><td><div class="comhead"><a href="user?id=b">b</a> <span class="age"><a href="item?id=2">5 minutes ago</a></span></div>
        <div class="comment"><div class="commtext c00">second\n<div class="reply"><a href="reply?id=2">reply</a></div></div></td></tr>
      <tr><td class="ind"></td><td><div class="comhead"></div><div class="comment">gone</div></td></tr>
    </table>
    <table><tr><td class="default">
      <div class="comment"><div class="commtext c00">outside &amp; ignored</div><div class="reply"><a href="reply?id=9">reply</a></div></div>
    </td></tr></table>`;

    expect(parseNewComments(html)).toEqual([
      {
        id: '1',
        level: 0,
        user: 'a',
        time_ago: '',
        content: '<p><div class="commtext c00">first</div><div class="reply"></div>',
        comments: [
          {
            id: '2',
            level: 1,
            user: 'b',
            time_ago: '',
            content: '<p><div class="commtext c00">second\n<div class="reply"></div></div>',
            comments: [],
          },
        ],
      },
      { id: '', level: 0, user: '', time_ago: '', content: '[deleted]', comments: [] },
    ]);
  });
});

describe('scraped endpoints', () => {
  it('serves scraped pages through the API entrypoint', async () => {
    vi.stubGlobal('fetch', async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url === 'https://news.ycombinator.com/newcomments') {
        return new Response(fixture('newcomments.html'), { status: 200 });
      }
      throw new Error('Unexpected fetch: ' + url);
    });

    const response = await handleApi(new Request('https://hnapi.internal/scrape/newcomments'));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(fixture('newcomments.expected.json'));
  });

  it('returns upstream errors without caching them', async () => {
    vi.stubGlobal('fetch', async () => new Response('nope', { status: 500 }));

    const response = await handleApi(new Request('https://hnapi.internal/scrape/active'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('{"error":"Hacker News page request failed (500)"}');
  });

  it('routes scraped paths through the gateway', async () => {
    vi.stubGlobal('fetch', async () => new Response(fixture('shownew.html'), { status: 200 }));

    const requests = [];
    const ctx = {
      exports: {
        Api: {
          fetch: async (request) => {
            requests.push(new URL(request.url).pathname);
            return handleApi(request);
          },
        },
      },
    };

    const response = await handleGateway(new Request('https://api.example.com/shownew?page=2'), ctx);
    expect(requests).toEqual(['/scrape/shownew']);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(fixtureJson('shownew.expected.json'));
  });
});
