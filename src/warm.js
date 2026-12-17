import { mapLimit } from './limit.js';

const WARMED_FEEDS = ['news', 'newest', 'show', 'ask', 'jobs', 'best'];
const WARMED_PAGES = [1, 2];
const WARMED_ITEM_FEEDS = ['news'];
const FEED_CONCURRENCY = 12;
const ITEM_CONCURRENCY = 6;

/**
 * @param {import('./gateway.js').GatewayContext} ctx
 * @returns {Promise<void>}
 */
export async function warmCache(ctx) {
  /**
   * @param {string} path
   * @returns {Promise<Response>}
   */
  const warm = async (path) => {
    const url = new URL(path, 'https://hnapi.internal');
    const response = await ctx.exports.Api.fetch(new Request(url.toString(), { method: 'GET' }));
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Warm request failed: ${path} (${response.status})`);
    }
    return response;
  };

  /** @type {Set<string>} */
  const itemIds = new Set();

  const feeds = WARMED_FEEDS.flatMap((feed) =>
    WARMED_PAGES.map((page) => ({ feed, path: '/feed/' + feed + (page > 1 ? '/' + page : '') }))
  );

  await mapLimit(feeds, FEED_CONCURRENCY, async ({ feed, path }) => {
    const response = await warm(path);
    if (WARMED_ITEM_FEEDS.includes(feed)) {
      const items = await response.json();
      for (const item of items) {
        if (item && item.id != null) itemIds.add(String(item.id));
      }
    } else {
      await response.body?.cancel();
    }
  });

  await mapLimit([...itemIds], ITEM_CONCURRENCY, async (id) => {
    const response = await warm('/item/' + id);
    await response.body?.cancel();
  });
}
