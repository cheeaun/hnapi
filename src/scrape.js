import { parse, serializeOuter } from 'parse5';

const HN_WEB_BASE = 'https://news.ycombinator.com';

export const SCRAPED_PAGES = ['shownew', 'active', 'noobstories', 'newcomments'];

/**
 * @typedef {Object} HtmlNode
 * @property {string} [tagName]
 * @property {string} [nodeName]
 * @property {string} [value]
 * @property {{ name: string, value: string }[]} [attrs]
 * @property {HtmlNode[]} [childNodes]
 * @property {HtmlNode} [parentNode]
 */

/**
 * @param {HtmlNode} node
 * @param {string} name
 * @returns {string|undefined}
 */
function attr(node, name) {
  const matches = /** @type {{ name: string, value: string }[]} */ (node.attrs || []);
  return matches.find((a) => a.name === name)?.value;
}

/**
 * @param {HtmlNode} node
 * @returns {string[]}
 */
function classes(node) {
  return (attr(node, 'class') || '').split(/\s+/).filter(Boolean);
}

/**
 * @param {HtmlNode} node
 * @param {string} name
 * @returns {boolean}
 */
function hasClass(node, name) {
  return classes(node).includes(name);
}

/**
 * @param {HtmlNode} root
 * @param {(node: HtmlNode) => boolean} pred
 * @returns {HtmlNode[]}
 */
function findAll(root, pred) {
  /** @type {HtmlNode[]} */
  const out = [];
  /** @param {HtmlNode} node */
  const walk = (node) => {
    for (const child of node.childNodes || []) {
      if (child.tagName && pred(child)) out.push(child);
      walk(child);
    }
  };
  walk(root);
  return out;
}

/**
 * @param {HtmlNode} root
 * @param {(node: HtmlNode) => boolean} pred
 * @returns {HtmlNode|null}
 */
function findFirst(root, pred) {
  /** @type {HtmlNode|null} */
  let found = null;
  /** @param {HtmlNode} node */
  const walk = (node) => {
    if (found) return;
    for (const child of node.childNodes || []) {
      if (child.tagName && pred(child)) {
        found = child;
        return;
      }
      walk(child);
      if (found) return;
    }
  };
  walk(root);
  return found;
}

/**
 * @param {HtmlNode} root
 * @param {(node: HtmlNode) => boolean} pred
 * @returns {HtmlNode[]}
 */
function findChildren(root, pred) {
  return (root.childNodes || []).filter((child) => child.tagName && pred(child));
}

/**
 * @param {HtmlNode} node
 * @returns {string}
 */
function textContent(node) {
  if (!node.tagName) return node.value || '';
  let out = '';
  for (const child of node.childNodes || []) out += textContent(child);
  return out;
}

/**
 * @param {HtmlNode} node
 * @returns {string}
 */
function innerHtml(node) {
  let out = '';
  for (const child of node.childNodes || []) {
    out += serializeOuter(/** @type {any} */ (child));
  }
  return out;
}

/**
 * @param {string} html
 * @returns {HtmlNode}
 */
function parseHtml(html) {
  if (!/[<>]/.test(html)) {
    throw new Error('Not HTML content');
  }
  return /** @type {HtmlNode} */ (/** @type {unknown} */ (parse(html)));
}

/**
 * @param {string} html
 * @returns {string}
 */
function cleanContent(html) {
  html = html.replace(/">-+<\/font/ig, '"></font');
  html = html.replace(/<\/?font[^<>]*>/ig, '');
  html = html.replace(/<\/p>/ig, '');
  if (!html.match(/^<p>/i)) html = '<p>' + html;
  return html;
}

/**
 * @typedef {Object} ScrapedStory
 * @property {string|null} id
 * @property {string} title
 * @property {string} url
 * @property {string|null} domain
 * @property {number|null} points
 * @property {string|null} user
 * @property {string} time_ago
 * @property {number} comments_count
 * @property {string} type
 */

/**
 * @param {string} html
 * @returns {ScrapedStory[]}
 */
export function parseStories(html) {
  const doc = parseHtml(html);
  const rows = findAll(doc, (node) => {
    if (node.tagName !== 'tr') return false;
    return findChildren(node, (child) => child.tagName === 'td' && (hasClass(child, 'title') || hasClass(child, 'subtext'))).length > 0;
  });

  const posts = [];
  for (let i = 0; i < rows.length; i += 2) {
    const row1 = rows[i];
    const row2 = rows[i + 1];
    if (!row2) break;

    const voteLink = findFirst(row1, (node) => node.tagName === 'a' && (attr(node, 'id') || '').startsWith('up'));
    const voteId = voteLink ? (attr(voteLink, 'id') || '').match(/\d+/) : null;
    let id = voteId ? voteId[0] : null;

    const cell1 = findChildren(row1, (node) => node.tagName === 'td' && hasClass(node, 'title')).find((td) =>
      findFirst(td, (node) => node.tagName === 'a')
    );
    if (!cell1) continue;
    const link = /** @type {HtmlNode} */ (findFirst(cell1, (node) => node.tagName === 'a'));
    const title = textContent(link).trim();
    const url = attr(link, 'href') || '';
    const comhead = findFirst(cell1, (node) => hasClass(node, 'comhead'));
    const domainMatch = (comhead ? textContent(comhead) : '').match(/\(\s?([^()]+)\s?\)/i);
    const domain = domainMatch ? domainMatch[1] : null;

    const cell2 = /** @type {HtmlNode} */ (findFirst(row2, (node) => node.tagName === 'td' && hasClass(node, 'subtext')));
    const scoreEl = findFirst(cell2, (node) => node.tagName === 'span' && (attr(node, 'id') || '').startsWith('score'));
    const parsedPoints = parseInt(scoreEl ? textContent(scoreEl) : '', 10);
    const points = Number.isNaN(parsedPoints) ? null : parsedPoints;
    const userLink = findFirst(cell2, (node) => node.tagName === 'a' && (attr(node, 'href') || '').startsWith('user'));
    const user = (userLink && textContent(userLink)) || null;

    const postLinks = findAll(cell2, (node) => node.tagName === 'a' && (attr(node, 'href') || '').startsWith('item'));
    const timeAgoLink = postLinks[0];
    let timeAgo = timeAgoLink ? textContent(timeAgoLink).trim() : '';
    const commentsCountLink = postLinks[1];
    const commentsCount =
      commentsCountLink && /\d/.test(textContent(commentsCountLink)) ? parseInt(textContent(commentsCountLink), 10) : 0;


    let type = 'link';
    if (url.match(/^item/i)) type = 'ask';
    if (!user) {
      type = 'job';
      const urlId = url.match(/\d+/);
      id = urlId ? urlId[0] : null;
      timeAgo = textContent(cell2).trim();
    }

    posts.push({
      id,
      title,
      url,
      domain,
      points,
      user,
      time_ago: timeAgo,
      comments_count: commentsCount,
      type,
    });
  }
  return posts;
}

/**
 * @typedef {Object} ScrapedComment
 * @property {string} id
 * @property {number} level
 * @property {string} user
 * @property {string} time_ago
 * @property {string} content
 * @property {ScrapedComment[]} comments
 */

/**
 * @param {string} html
 * @returns {ScrapedComment[]}
 */
export function parseNewComments(html) {
  const doc = parseHtml(html);
  const container = findFirst(doc, (node) => attr(node, 'id') === 'bigbox') || doc;
  const rows = findAll(container, (node) => {
    if (node.tagName !== 'tr') return false;
    if (!findFirst(node, (child) => child.tagName === 'div' && hasClass(child, 'comment'))) return false;
    return !findFirst(node, (child) => child.tagName === 'tr');
  });

  /** @type {ScrapedComment[]} */
  const comments = [];
  for (const row of rows) {
    let user = '';
    let timeAgo = '';
    let id = '';
    let content = '[deleted]';
    const levelImg = findFirst(row, (node) => node.tagName === 'img' && (attr(node, 'src') || '').includes('s.gif'));
    const level = levelImg ? parseInt(attr(levelImg, 'width') || '', 10) / 40 : 0;
    const metadata = findFirst(row, (node) => hasClass(node, 'comhead') && findFirst(node, (c) => c.tagName === 'a') !== null);

    if (metadata) {
      const userLink = findFirst(metadata, (node) => node.tagName === 'a' && (attr(node, 'href') || '').startsWith('user'));
      user = userLink ? textContent(userLink) : '';
      if (userLink && userLink.parentNode) {
        const siblings = userLink.parentNode.childNodes || [];
        const next = siblings[siblings.indexOf(userLink) + 1];
        timeAgo = next ? (next.tagName ? textContent(next) : next.value || '').replace('|', '').trim() : '';
      }
      const itemLink = findFirst(metadata, (node) => node.tagName === 'a' && (attr(node, 'href') || '').startsWith('item'));
      const itemId = itemLink ? (attr(itemLink, 'href') || '').match(/\d+/) : null;
      id = itemId ? itemId[0] : '';

      const commentEl = findFirst(row, (node) => node.tagName === 'div' && hasClass(node, 'comment'));
      const replyLink = commentEl
        ? findFirst(commentEl, (node) => node.tagName === 'a' && (attr(node, 'href') || '').startsWith('reply'))
        : null;
      if (replyLink && replyLink.parentNode) {
        const parent = replyLink.parentNode;
        if (parent.tagName === 'u' && parent.parentNode) {
          const grandparent = parent.parentNode;
          grandparent.childNodes = (grandparent.childNodes || []).filter((child) => child !== parent);
        } else {
          parent.childNodes = (parent.childNodes || []).filter((child) => child !== replyLink);
        }
      }
      content = cleanContent(commentEl ? innerHtml(commentEl) : '');
    }

    comments.push({ id, level, user, time_ago: timeAgo, content, comments: [] });
  }

  for (let i = 0; i < comments.length; i++) {
    const comment = comments[i];
    const level = comment.level;
    if (level > 0) {
      let index = i;
      let parentComment;
      do {
        parentComment = comments[--index];
      } while (parentComment.level >= level);
      parentComment.comments.push(comment);
    }
  }

  return comments.filter((comment) => comment.level === 0);
}

/**
 * @param {string} name
 * @returns {Promise<string>}
 */
export async function fetchScrapedPage(name) {
  if (!SCRAPED_PAGES.includes(name)) throw new Error('Unknown page: ' + name);
  const response = await fetch(`${HN_WEB_BASE}/${name}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; hnapi/1.0; +https://github.com/cheeaun/hnapi)',
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!response.ok) {
    try {
      await response.body?.cancel();
    } catch {
      // ignore
    }
    throw new Error(`Hacker News page request failed (${response.status})`);
  }
  return response.text();
}
