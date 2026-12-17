/** @typedef {import('./types.js').HnItem} HnItem */
import { createLimiter } from './limit.js';

const HN_API_BASE = 'https://hacker-news.firebaseio.com/v0';
const STORIES_PER_PAGE = 30;
const CACHE_TTL = 60;
const FETCH_CONCURRENCY = 16;

/** @type {Record<string, string>} */
export const FEED_ENDPOINTS = {
  news: 'topstories',
  newest: 'newstories',
  show: 'showstories',
  ask: 'askstories',
  jobs: 'jobstories',
  best: 'beststories',
};

/**
 * @template T
 * @param {string} path
 * @returns {Promise<T>}
 */
async function fetchJson(path) {
  const response = await fetch(`${HN_API_BASE}${path}`, {
    cf: { cacheTtl: CACHE_TTL, cacheEverything: true },
  });
  if (!response.ok) {
    try {
      await response.body?.cancel();
    } catch {
      // ignore
    }
    throw new Error(`Hacker News API request failed (${response.status})`);
  }
  return /** @type {T} */ (await response.json());
}

/**
 * @param {number|string} id
 * @returns {Promise<HnItem|null>}
 */
export async function fetchItem(id) {
  const item = await fetchJson(`/item/${id}.json`);
  return /** @type {HnItem|null} */ (item) || null;
}

/**
 * @param {string} base
 * @param {number} page
 * @returns {Promise<HnItem[]>}
 */
export async function fetchStories(base, page) {
  const endpoint = FEED_ENDPOINTS[base];
  if (!endpoint) throw new Error('Unknown feed: ' + base);

  const ids = /** @type {number[]|null} */ (await fetchJson(`/${endpoint}.json`));
  if (!Array.isArray(ids)) return [];

  const startIndex = (page - 1) * STORIES_PER_PAGE;
  const pageIds = ids.slice(startIndex, startIndex + STORIES_PER_PAGE);
  const limit = createLimiter(FETCH_CONCURRENCY);
  const items = await Promise.all(pageIds.map((id) => limit(() => fetchItem(id))));
  return /** @type {HnItem[]} */ (items.filter(Boolean));
}

/**
 * @param {number|string} id
 * @param {boolean} isRoot
 * @param {<T>(fn: () => Promise<T>) => Promise<T>} limit
 * @returns {Promise<HnItem|undefined>}
 */
async function expandItem(id, isRoot, limit) {
  /** @type {HnItem|null} */
  let item;
  try {
    item = await limit(() => fetchItem(id));
  } catch (error) {
    if (isRoot) throw error;
    return undefined;
  }
  if (!item) return undefined;

  /** @type {Promise<(HnItem|undefined)[]>|undefined} */
  let kidsPromise;
  if (item.kids && item.kids.length) {
    kidsPromise = Promise.all(item.kids.map((kid) => expandItem(kid, false, limit)));
  }

  /** @type {Promise<(HnItem|null)[]>|undefined} */
  let partsPromise;
  if (item.type == 'poll' && item.parts && item.parts.length) {
    partsPromise = Promise.all(item.parts.map((partId) => limit(() => fetchItem(partId))));
  }

  const [parts, kids] = await Promise.all([
    partsPromise ?? Promise.resolve(undefined),
    kidsPromise ?? Promise.resolve(undefined),
  ]);

  if (parts && parts.length) item._parts = parts;
  if (kids && kids.length) item._kids = kids;

  return item;
}

/**
 * @param {string} id
 * @returns {Promise<HnItem|null>}
 */
export async function fetchItemTree(id) {
  const item = await expandItem(id, true, createLimiter(FETCH_CONCURRENCY));
  return item || null;
}
