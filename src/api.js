import { Hono } from 'hono';
import { CACHE_CONTROL, JSON_CONTENT_TYPE } from './constants.js';
import { formatItem, formatRootInfo, formatStory } from './format.js';
import { FEED_ENDPOINTS, fetchItemTree, fetchStories } from './hn.js';
import { SCRAPED_PAGES, fetchScrapedPage, parseNewComments, parseStories } from './scrape.js';

/**
 * @param {unknown} data
 * @param {{ cacheable?: boolean, pretty?: boolean }} [options]
 * @returns {Response}
 */
function jsonResponse(data, options = {}) {
  const { cacheable = true, pretty = false } = options;
  const headers = new Headers();
  headers.set('Content-Type', JSON_CONTENT_TYPE);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cache-Control', cacheable ? CACHE_CONTROL : 'no-store');

  const body = pretty ? JSON.stringify(data, null, 4) : JSON.stringify(data);
  return new Response(body, { status: 200, headers });
}

/**
 * @param {unknown} error
 * @returns {string}
 */
function errorMessage(error) {
  if (error instanceof Error) {
    return error.message || JSON.stringify(error);
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

const api = new Hono();

api.get('/root', () => jsonResponse(formatRootInfo(), { pretty: true }));

/**
 * @param {any} c
 * @param {number} page
 * @returns {Promise<Response>}
 */
async function feedResponse(c, page) {
  const base = c.req.param('base');
  if (!base || !FEED_ENDPOINTS[base] || !(page >= 1 && page <= 10)) {
    throw new Error('Not found');
  }
  const items = await fetchStories(base, page);
  return jsonResponse(items.map(formatStory));
}

api.get('/feed/:base', (c) => feedResponse(c, 1));
api.get('/feed/:base/:page', (c) => feedResponse(c, parseInt(c.req.param('page') || '', 10)));

api.get('/scrape/:name', async (c) => {
  const name = c.req.param('name');
  if (!name || !SCRAPED_PAGES.includes(name)) {
    throw new Error('Not found');
  }
  const html = await fetchScrapedPage(name);
  const data = name === 'newcomments' ? parseNewComments(html) : parseStories(html);
  return jsonResponse(data);
});

api.get('/item/:id', async (c) => {
  const id = c.req.param('id');
  if (!id || !/^\d+$/.test(id)) {
    throw new Error('Item ' + id + ' not found');
  }
  const item = await fetchItemTree(id);
  if (!item) {
    return jsonResponse({ error: `Item ${id} not found` });
  }
  return jsonResponse(formatItem(item));
});

api.notFound(() => jsonResponse({ error: 'Not found' }, { cacheable: false }));

api.onError((error) => jsonResponse({ error: errorMessage(error) }, { cacheable: false }));

/**
 * @param {Request} request
 * @returns {Promise<Response>}
 */
export async function handleApi(request) {
  return api.fetch(request);
}
