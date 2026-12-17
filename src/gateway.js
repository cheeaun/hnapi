import { Hono } from 'hono';
import { CACHE_CONTROL, JSON_CONTENT_TYPE } from './constants.js';
import { resolveRoute } from './routes.js';

/**
 * @typedef {{ fetch(request: Request): Promise<Response> }} ApiBinding
 * @typedef {ExecutionContext & { exports: { Api: ApiBinding } }} GatewayContext
 */

/** @type {Record<string, string>} */
const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const FEEDS = ['news', 'news2', 'newest', 'ask', 'show', 'jobs', 'best', 'shownew', 'active', 'noobstories', 'newcomments'];

/**
 * @param {string} value
 * @returns {string}
 */
function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/**
 * @param {string} method
 * @param {string} pathname
 * @returns {Response}
 */
function notFoundResponse(method, pathname) {
  const headers = new Headers();
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cache-Control', CACHE_CONTROL);

  const body =
    '<!DOCTYPE html>\n' +
    '<html lang="en">\n' +
    '<head>\n' +
    '<meta charset="utf-8">\n' +
    '<title>Error</title>\n' +
    '</head>\n' +
    '<body>\n' +
    `<pre>Cannot ${method} ${escapeHtml(pathname)}</pre>\n` +
    '</body>\n' +
    '</html>\n';

  return new Response(method === 'HEAD' ? null : body, { status: 404, headers });
}

/**
 * @param {unknown} error
 * @param {boolean} isHead
 * @returns {Response}
 */
function errorResponse(error, isHead) {
  const message =
    error instanceof Error
      ? error.message || JSON.stringify(error)
      : (() => {
          try {
            return JSON.stringify(error);
          } catch {
            return String(error);
          }
        })();

  const headers = new Headers();
  headers.set('Content-Type', JSON_CONTENT_TYPE);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cache-Control', 'no-store');

  return new Response(isHead ? null : JSON.stringify({ error: message }), { status: 200, headers });
}

const gateway = new Hono();

gateway.use('*', async (c, next) => {
  if (c.req.method === 'OPTIONS') {
    const headers = new Headers();
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Allow-Methods', 'GET,HEAD,PUT,PATCH,POST,DELETE');
    headers.set('Cache-Control', CACHE_CONTROL);
    headers.set('Vary', 'Access-Control-Request-Headers');
    const requestedHeaders = c.req.header('Access-Control-Request-Headers');
    if (requestedHeaders) headers.set('Access-Control-Allow-Headers', requestedHeaders);
    return new Response(null, { status: 204, headers });
  }

  await next();

  if (c.res) {
    const headers = new Headers(c.res.headers);
    headers.set('Access-Control-Allow-Origin', '*');
    if (!headers.has('Cache-Control')) headers.set('Cache-Control', CACHE_CONTROL);
    c.res = new Response(c.res.body, { status: c.res.status, statusText: c.res.statusText, headers });
  }
});

/**
 * @param {any} c
 * @param {string} internalPath
 * @returns {Promise<Response>}
 */
async function proxy(c, internalPath) {
  const ctx = /** @type {GatewayContext} */ (c.executionCtx);
  const isHead = c.req.method.toUpperCase() === 'HEAD';
  const internalUrl = new URL(internalPath, 'https://hnapi.internal');
  const inner = await ctx.exports.Api.fetch(new Request(internalUrl.toString(), { method: 'GET' }));
  const headers = new Headers(inner.headers);

  if (isHead) {
    return new Response(null, { status: inner.status, headers });
  }
  return new Response(inner.body, { status: inner.status, headers });
}

gateway.on(['GET', 'HEAD'], '/', (c) => proxy(c, '/root'));

for (const feed of FEEDS) {
  gateway.on(['GET', 'HEAD'], '/' + feed, (c) => {
    const url = new URL(c.req.url);
    const internalPath = resolveRoute(url);
    if (!internalPath) return notFoundResponse(c.req.method.toUpperCase(), url.pathname);
    return proxy(c, internalPath);
  });
}

gateway.on(['GET', 'HEAD'], '/item/:id', (c) => {
  const id = c.req.param('id');
  if (!id || !/^\d+$/.test(id)) {
    return notFoundResponse(c.req.method.toUpperCase(), new URL(c.req.url).pathname);
  }
  return proxy(c, '/item/' + id);
});

gateway.on(['GET', 'HEAD'], '/favicon.ico', () => new Response(null, { status: 204 }));

gateway.on(['GET', 'HEAD'], '/robots.txt', (c) =>
  new Response(c.req.method.toUpperCase() === 'HEAD' ? null : 'User-agent: *\nDisallow: /', {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  })
);

gateway.notFound((c) => notFoundResponse(c.req.method.toUpperCase(), new URL(c.req.url).pathname));

gateway.onError((error, c) => errorResponse(error, c.req.method.toUpperCase() === 'HEAD'));

/**
 * @param {Request} request
 * @param {GatewayContext} ctx
 * @returns {Promise<Response>}
 */
export async function handleGateway(request, ctx) {
  return gateway.fetch(request, {}, ctx);
}
