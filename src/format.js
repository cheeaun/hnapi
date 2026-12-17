import { decode } from 'he';
import { timeAgo } from './timeAgo.js';

/** @typedef {import('./types.js').HnItem} HnItem */

/** @type {Record<string, string>} */
const TYPE_MAPPING = {
  story: 'link',
};

/**
 * @param {string|undefined} html
 * @returns {string|undefined}
 */
export function cleanText(html) {
  if (!html) return undefined;
  html = html.replace(/<\/p>/ig, '');
  if (!html.match(/^<p>/i)) html = '<p>' + html;
  return html;
}

/**
 * @param {string} rawUrl
 * @returns {string|undefined}
 */
export function domainOf(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    let hostname = parsed.hostname;
    if (hostname.startsWith('[') && hostname.endsWith(']')) {
      hostname = hostname.slice(1, -1);
    }
    if (!hostname) return undefined;
    return hostname.replace(/^www\./i, '');
  } catch {
    return undefined;
  }
}

/**
 * @param {number|undefined} time
 * @returns {string}
 */
function timeAgoFor(time) {
  return timeAgo(/** @type {number} */ (time) * 1000);
}

/**
 * @returns {Record<string, unknown>}
 */
export function formatRootInfo() {
  return {
    name: 'hnapi',
    desc: 'Unofficial Hacker News API',
    version: '1.0.0',
    project_url: 'https://github.com/cheeaun/hnapi/',
    documentation_url: 'https://github.com/cheeaun/hnapi/wiki/API-Documentation',
    author: 'cheeaun',
    author_url: 'http://cheeaun.com/',
    runtime: 'cloudflare-workers',
  };
}

/**
 * @param {HnItem} item
 * @returns {Record<string, unknown>}
 */
export function formatStory(item) {
  const commentsCount = item.descendants || 0;

  /** @type {Record<string, unknown>} */
  const output = {
    id: item.id,
    title: decode(/** @type {string} */ (item.title)),
    points: item.score,
    user: item.by,
    time: item.time,
    time_ago: timeAgoFor(item.time),
    comments_count: commentsCount,
    type: (item.type && TYPE_MAPPING[item.type]) || item.type,
  };

  if (item.url) {
    output.url = item.url;
    output.domain = domainOf(item.url);
  } else {
    output.url = 'item?id=' + item.id;
  }

  if (item.type == 'job') {
    output.user = output.points = null;
  }

  if (item.type == 'story' && (output.url + '').match(/^item/i) && item.title && item.title.match(/^ask/i)) {
    output.type = 'ask';
  }

  return output;
}

/**
 * @param {HnItem} item
 * @returns {Record<string, unknown>}
 */
export function formatItem(item) {
  /** @type {Record<string, unknown>} */
  const output = {
    id: item.id,
    title: item.title ? decode(item.title) : '',
    points: item.score,
    user: item.by,
    time: item.time,
    time_ago: timeAgoFor(item.time),
    type: (item.type && TYPE_MAPPING[item.type]) || item.type,
    content: item.deleted ? '[deleted]' : cleanText(item.text),
    deleted: item.deleted,
    dead: item.dead,
  };

  if (item.url) {
    output.url = item.url;
    output.domain = domainOf(item.url);
  } else {
    output.url = 'item?id=' + item.id;
  }

  if (item.type == 'job') {
    output.user = output.points = null;
  }

  if (item._parts && item._parts.length) {
    output.poll = item._parts.map((part) => ({
      item: part?.text,
      points: part?.score,
    }));
  }

  let commentsCount = 0;

  /**
   * @param {Record<string, unknown>} obj
   * @param {(HnItem|undefined)[]|undefined} kids
   * @param {number} level
   */
  const formatComments = (obj, kids, level) => {
    if (kids && kids.length) {
      const filtered = /** @type {HnItem[]} */ (kids.filter(Boolean));
      if (!filtered.length) {
        obj.comments = [];
        return;
      }
      commentsCount += filtered.length;
      obj.comments = filtered.map((kid) => {
        /** @type {Record<string, unknown>} */
        const res = {
          id: kid.id,
          level,
          user: kid.by,
          time: kid.time,
          time_ago: timeAgoFor(kid.time),
          content: kid.deleted ? '[deleted]' : cleanText(kid.text),
          deleted: kid.deleted,
          dead: kid.dead,
        };
        formatComments(res, kid._kids, level + 1);
        return res;
      });
    } else {
      obj.comments = [];
    }
  };
  formatComments(output, item._kids, 0);
  output.comments_count = commentsCount;

  return output;
}
