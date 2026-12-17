import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanText, domainOf, formatItem, formatRootInfo, formatStory } from '../src/format.js';

const NOW = new Date('2026-12-17T03:00:00Z');
const NOW_EPOCH = Math.floor(NOW.getTime() / 1000);

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterAll(() => {
  vi.useRealTimers();
});

describe('cleanText', () => {
  it('prepends <p> and removes closing tags', () => {
    expect(cleanText('hello')).toBe('<p>hello');
    expect(cleanText('<p>hello</p></p>')).toBe('<p>hello');
    expect(cleanText('')).toBeUndefined();
    expect(cleanText(undefined)).toBeUndefined();
  });
});

describe('domainOf', () => {
  it('strips www and lowercases hostnames', () => {
    expect(domainOf('https://www.Example.com:8080/a?b=1')).toBe('example.com');
    expect(domainOf('https://sub.example.com/path')).toBe('sub.example.com');
    expect(domainOf('http://ycombinator.com')).toBe('ycombinator.com');
  });

  it('handles IPv6 and invalid URLs', () => {
    expect(domainOf('https://[2001:db8::1]:443/x')).toBe('2001:db8::1');
    expect(domainOf('not a url')).toBeUndefined();
  });
});

describe('formatRootInfo', () => {
  it('uses the hnapi name', () => {
    expect(formatRootInfo().name).toBe('hnapi');
    expect(formatRootInfo().runtime).toBe('cloudflare-workers');
  });
});

describe('formatStory', () => {
  it('formats a story with url, domain, entities and relative time', () => {
    const output = formatStory({
      id: 123,
      type: 'story',
      title: 'Tom &amp; Jerry&#x27;s',
      url: 'https://www.Example.com:8080/a?b=1',
      score: 42,
      by: 'alice',
      time: NOW_EPOCH - 7200,
      descendants: 7,
    });
    expect(JSON.stringify(output)).toBe(
      '{"id":123,"title":"Tom & Jerry\'s","points":42,"user":"alice","time":' +
        (NOW_EPOCH - 7200) +
        ',"time_ago":"2 hours ago","comments_count":7,"type":"link","url":"https://www.Example.com:8080/a?b=1","domain":"example.com"}'
    );
  });

  it('identifies Ask HN stories and simulates local links', () => {
    const output = formatStory({
      id: 124,
      type: 'story',
      title: 'Ask HN: Why?',
      score: 5,
      by: 'bob',
      time: NOW_EPOCH - 60,
      descendants: 0,
    });
    expect(JSON.stringify(output)).toBe(
      '{"id":124,"title":"Ask HN: Why?","points":5,"user":"bob","time":' +
        (NOW_EPOCH - 60) +
        ',"time_ago":"a minute ago","comments_count":0,"type":"ask","url":"item?id=124"}'
    );
  });

  it('nulls user and points for jobs', () => {
    const output = formatStory({
      id: 125,
      type: 'job',
      title: 'Job',
      url: 'https://www.acme.com/jobs',
      score: 1,
      by: 'who',
      time: NOW_EPOCH - 90000,
      descendants: 0,
    });
    expect(JSON.stringify(output)).toBe(
      '{"id":125,"title":"Job","points":null,"user":null,"time":' +
        (NOW_EPOCH - 90000) +
        ',"time_ago":"a day ago","comments_count":0,"type":"job","url":"https://www.acme.com/jobs","domain":"acme.com"}'
    );
  });

  it('keeps poll type', () => {
    const output = formatStory({
      id: 126,
      type: 'poll',
      title: 'Poll: x',
      score: 10,
      by: 'pg',
      time: NOW_EPOCH - 3600,
      descendants: 2,
    });
    expect(JSON.stringify(output)).toBe(
      '{"id":126,"title":"Poll: x","points":10,"user":"pg","time":' +
        (NOW_EPOCH - 3600) +
        ',"time_ago":"an hour ago","comments_count":2,"type":"poll","url":"item?id=126"}'
    );
  });
});

describe('formatItem', () => {
  it('formats deleted/dead fields, poll parts and nested comments', () => {
    const output = formatItem({
      id: 5,
      type: 'comment',
      by: 'x',
      time: NOW_EPOCH - 3600,
      text: 'text &amp; more',
      dead: true,
      deleted: undefined,
      kids: undefined,
      _kids: [],
    });
    expect(JSON.stringify(output)).toBe(
      '{"id":5,"title":"","user":"x","time":' +
        (NOW_EPOCH - 3600) +
        ',"time_ago":"an hour ago","type":"comment","content":"<p>text &amp; more","dead":true,"url":"item?id=5","comments":[],"comments_count":0}'
    );

    const poll = formatItem({
      id: 126809,
      type: 'poll',
      title: 'Poll title',
      score: 47,
      by: 'pg',
      time: NOW_EPOCH - 3600,
      _parts: [
        { text: 'Option A', score: 73, id: 1 },
        { text: 'Option B', score: 49, id: 2 },
      ],
      _kids: [
        { id: 10, type: 'comment', by: 'a', time: NOW_EPOCH - 1800, text: 'hi', _kids: [] },
        undefined,
        { id: 11, type: 'comment', by: 'b', time: NOW_EPOCH - 120, text: 'yo', deleted: true, _kids: [] },
      ],
    });
    expect(poll.poll).toEqual([
      { item: 'Option A', points: 73 },
      { item: 'Option B', points: 49 },
    ]);
    expect(poll.comments_count).toBe(2);
    expect(poll.comments[0]).toMatchObject({ id: 10, level: 0, user: 'a', content: '<p>hi', comments: [] });
    expect(poll.comments[1]).toMatchObject({ id: 11, level: 0, user: 'b', content: '[deleted]', deleted: true, comments: [] });
  });
});
