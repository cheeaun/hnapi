import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function fixture(name) {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');
}

export function fixtureJson(name) {
  return JSON.parse(fixture(name));
}

export function mockHnFetch(options = {}) {
  const items = options.items ?? {};

  return async (input) => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
    const parsed = new URL(url);

    if (parsed.hostname === 'hacker-news.firebaseio.com') {
      if (parsed.pathname === '/v0/topstories.json') {
        return new Response(JSON.stringify(options.topstories ?? []), { status: 200 });
      }
      const itemMatch = /^\/v0\/item\/([^/]+)\.json$/.exec(parsed.pathname);
      if (itemMatch) {
        return new Response(JSON.stringify(items[itemMatch[1]] ?? null), { status: 200 });
      }
      throw new Error('Unexpected HN API fetch: ' + url);
    }

    throw new Error('Unexpected fetch: ' + url);
  };
}
