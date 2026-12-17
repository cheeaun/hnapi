const WARMED_FEEDS = ['news', 'newest', 'show', 'ask', 'jobs', 'best'];
const WARMED_PAGES = [1, 2];
const WARMED_ITEM_FEEDS = ['news'];
const WARMED_SCRAPED = ['shownew', 'active', 'noobstories', 'newcomments'];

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

  for (const feed of WARMED_FEEDS) {
    for (const page of WARMED_PAGES) {
      const path = '/feed/' + feed + (page > 1 ? '/' + page : '');
      const response = await warm(path);
      if (WARMED_ITEM_FEEDS.includes(feed)) {
        const items = await response.json();
        for (const item of items) {
          if (item && item.id != null) itemIds.add(String(item.id));
        }
      } else {
        await response.body?.cancel();
      }
    }
  }

  for (const page of WARMED_SCRAPED) {
    const response = await warm('/scrape/' + page);
    await response.body?.cancel();
  }

  for (const id of itemIds) {
    const response = await warm('/item/' + id);
    await response.body?.cancel();
  }
}
