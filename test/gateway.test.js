import { describe, expect, it } from 'vitest';
import { CACHE_CONTROL, JSON_CONTENT_TYPE } from '../src/constants.js';
import { handleGateway } from '../src/gateway.js';

function jsonResponse() {
  return new Response('[{"id":1}]', {
    status: 200,
    headers: {
      'Content-Type': JSON_CONTENT_TYPE,
      'X-Content-Type-Options': 'nosniff',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': CACHE_CONTROL,
    },
  });
}

function makeGateway(responder = jsonResponse) {
  const requests = [];
  const ctx = {
    exports: {
      Api: {
        fetch: async (request) => {
          requests.push(request);
          return await responder(request);
        },
      },
    },
    waitUntil() {},
    passThroughOnException() {},
  };
  return { ctx, requests };
}

describe('handleGateway', () => {
  it('canonicalizes query params and strips caller headers before caching', async () => {
    const { ctx, requests } = makeGateway();
    const request = new Request('https://api.example.com/news?foo=bar&callback=cb123', {
      headers: {
        Authorization: 'Bearer secret',
        Cookie: 'a=b',
      },
    });

    const response = await handleGateway(request, ctx);

    expect(requests.map((r) => r.url)).toEqual(['https://hnapi.internal/feed/news']);
    expect(requests[0].method).toBe('GET');
    expect(requests[0].headers.get('authorization')).toBeNull();
    expect(requests[0].headers.get('cookie')).toBeNull();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(JSON_CONTENT_TYPE);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe(CACHE_CONTROL);
    expect(await response.text()).toBe('[{"id":1}]');
  });

  it('shares canonical cache keys for news2 and page=2', async () => {
    const a = makeGateway();
    await handleGateway(new Request('https://api.example.com/news2'), a.ctx);
    expect(a.requests.map((r) => r.url)).toEqual(['https://hnapi.internal/feed/news/2']);

    const b = makeGateway();
    await handleGateway(new Request('https://api.example.com/news?page=2'), b.ctx);
    expect(b.requests.map((r) => r.url)).toEqual(['https://hnapi.internal/feed/news/2']);
  });

  it('routes items with random query params to the same canonical path', async () => {
    const { ctx, requests } = makeGateway(() => new Response('{"id":1}', { status: 200 }));
    const response = await handleGateway(new Request('https://api.example.com/item/1?cb=random'), ctx);
    expect(requests.map((r) => r.url)).toEqual(['https://hnapi.internal/item/1']);
    expect(await response.text()).toBe('{"id":1}');
  });

  it('ignores callback params and returns JSON', async () => {
    const { ctx, requests } = makeGateway(
      () =>
        new Response('{\n    "name": "hnapi"\n}', {
          status: 200,
          headers: { 'Content-Type': JSON_CONTENT_TYPE },
        })
    );
    const response = await handleGateway(new Request('https://api.example.com/?callback=cb'), ctx);
    expect(requests.map((r) => r.url)).toEqual(['https://hnapi.internal/root']);
    expect(response.headers.get('content-type')).toBe(JSON_CONTENT_TYPE);
    expect(await response.text()).toBe('{\n    "name": "hnapi"\n}');
  });

  it('handles unknown routes and methods', async () => {
    const { ctx, requests } = makeGateway();

    const notFound = await handleGateway(new Request('https://api.example.com/nope?x=1'), ctx);
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(notFound.headers.get('cache-control')).toBe(CACHE_CONTROL);
    expect(await notFound.text()).toBe(
      '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Error</title>\n</head>\n<body>\n<pre>Cannot GET /nope</pre>\n</body>\n</html>\n'
    );

    const post = await handleGateway(new Request('https://api.example.com/news', { method: 'POST' }), ctx);
    expect(post.status).toBe(404);
    expect(await post.text()).toContain('<pre>Cannot POST /news</pre>');

    const trailingSlash = await handleGateway(new Request('https://api.example.com/news/'), ctx);
    expect(trailingSlash.status).toBe(404);
    expect(await trailingSlash.text()).toContain('<pre>Cannot GET /news/</pre>');

    const badItem = await handleGateway(new Request('https://api.example.com/item/abc'), ctx);
    expect(badItem.status).toBe(404);
    expect(await badItem.text()).toContain('<pre>Cannot GET /item/abc</pre>');
    expect(requests).toHaveLength(0);
  });

  it('passes clamped page params through Hono routes', async () => {
    const { ctx, requests } = makeGateway();
    await handleGateway(new Request('https://api.example.com/ask?page=99'), ctx);
    expect(requests.map((r) => r.url)).toEqual(['https://hnapi.internal/feed/ask/10']);
  });

  it('handles OPTIONS preflight, robots.txt and favicon.ico', async () => {
    const { ctx } = makeGateway();

    const options = await handleGateway(
      new Request('https://api.example.com/anything', {
        method: 'OPTIONS',
        headers: { 'Access-Control-Request-Headers': 'x-test' },
      }),
      ctx
    );
    expect(options.status).toBe(204);
    expect(options.headers.get('access-control-allow-origin')).toBe('*');
    expect(options.headers.get('access-control-allow-methods')).toBe('GET,HEAD,PUT,PATCH,POST,DELETE');
    expect(options.headers.get('access-control-allow-headers')).toBe('x-test');
    expect(options.headers.get('vary')).toBe('Access-Control-Request-Headers');
    expect(await options.text()).toBe('');

    const robots = await handleGateway(new Request('https://api.example.com/robots.txt'), ctx);
    expect(robots.status).toBe(200);
    expect(robots.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await robots.text()).toBe('User-agent: *\nDisallow: /');

    const robotsHead = await handleGateway(
      new Request('https://api.example.com/robots.txt', { method: 'HEAD' }),
      ctx
    );
    expect(robotsHead.status).toBe(200);
    expect(robotsHead.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await robotsHead.text()).toBe('');

    const favicon = await handleGateway(new Request('https://api.example.com/favicon.ico'), ctx);
    expect(favicon.status).toBe(204);
    expect(await favicon.text()).toBe('');
  });

  it('handles HEAD requests without a body', async () => {
    const { ctx, requests } = makeGateway();

    const head = await handleGateway(new Request('https://api.example.com/news', { method: 'HEAD' }), ctx);
    expect(requests.map((r) => r.url)).toEqual(['https://hnapi.internal/feed/news']);
    expect(head.status).toBe(200);
    expect(head.headers.get('content-type')).toBe(JSON_CONTENT_TYPE);
    expect(await head.text()).toBe('');
  });

  it('returns error JSON when the inner entrypoint throws', async () => {
    const { ctx } = makeGateway(() => {
      throw new Error('boom');
    });

    const response = await handleGateway(new Request('https://api.example.com/news'), ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(JSON_CONTENT_TYPE);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('{"error":"boom"}');
  });
});
