import { describe, expect, it } from 'vitest';
import { parsePage, resolveRoute } from '../src/routes.js';

function route(path) {
  return resolveRoute(new URL('https://api.example.com' + path));
}

describe('parsePage', () => {
  it('matches the clamp and parseInt behavior', () => {
    expect(parsePage(null)).toBe(1);
    expect(parsePage('')).toBe(1);
    expect(parsePage('abc')).toBe(1);
    expect(parsePage('0')).toBe(1);
    expect(parsePage('-3')).toBe(1);
    expect(parsePage('2abc')).toBe(2);
    expect(parsePage('10')).toBe(10);
    expect(parsePage('11')).toBe(10);
  });
});

describe('resolveRoute', () => {
  it('canonicalizes feeds and pages', () => {
    expect(route('/news')).toBe('/feed/news');
    expect(route('/news?page=2')).toBe('/feed/news/2');
    expect(route('/news2')).toBe('/feed/news/2');
    expect(route('/news2?page=3')).toBe('/feed/news/2');
    expect(route('/news?page=99')).toBe('/feed/news/10');
    expect(route('/news?page=abc&foo=bar')).toBe('/feed/news');
    expect(route('/newest?page=2')).toBe('/feed/newest/2');
    expect(route('/jobs')).toBe('/feed/jobs');
    expect(route('/best')).toBe('/feed/best');
  });

  it('routes scraped pages and ignores query params', () => {
    expect(route('/shownew')).toBe('/scrape/shownew');
    expect(route('/active?page=2')).toBe('/scrape/active');
    expect(route('/noobstories')).toBe('/scrape/noobstories');
    expect(route('/newcomments')).toBe('/scrape/newcomments');
  });

  it('routes items', () => {
    expect(route('/item/123?x=1')).toBe('/item/123');
    expect(route('/item/0001')).toBe('/item/0001');
  });

  it('routes root and ignores query params', () => {
    expect(route('/?callback=cb')).toBe('/root');
    expect(route('/?foo=bar')).toBe('/root');
  });

  it('returns null for unknown paths and trailing slashes', () => {
    expect(route('/news/')).toBeNull();
    expect(route('/item/abc')).toBeNull();
    expect(route('/item/')).toBeNull();
    expect(route('/item/123/')).toBeNull();
    expect(route('/user/pg')).toBeNull();
    expect(route('/comments/1')).toBeNull();
    expect(route('/nope')).toBeNull();
    expect(route('/newcomments/')).toBeNull();
  });
});
