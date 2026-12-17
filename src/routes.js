/**
 * @param {string|null} raw
 * @returns {number}
 */
export function parsePage(raw) {
  const parsed = raw === null ? NaN : parseInt(raw, 10);
  return Math.min(10, Math.max(1, parsed || 1));
}

const FEED_RE = /^\/(news|news2|newest|ask|show|jobs|best)$/;
const SCRAPED_RE = /^\/(shownew|active|noobstories|newcomments)$/;
const ITEM_RE = /^\/item\/(\d+)$/;

/**
 * @param {URL} url
 * @returns {string|null}
 */
export function resolveRoute(url) {
  const pathname = url.pathname;

  if (pathname === '/') {
    return '/root';
  }

  const feedMatch = FEED_RE.exec(pathname);
  if (feedMatch) {
    const rawBase = feedMatch[1];
    const page = parsePage(url.searchParams.get('page'));

    if (rawBase === 'news2') {
      return '/feed/news/2';
    }

    return '/feed/' + rawBase + (page > 1 ? '/' + page : '');
  }

  const scrapedMatch = SCRAPED_RE.exec(pathname);
  if (scrapedMatch) {
    return '/scrape/' + scrapedMatch[1];
  }

  const itemMatch = ITEM_RE.exec(pathname);
  if (itemMatch) {
    return '/item/' + itemMatch[1];
  }

  return null;
}
