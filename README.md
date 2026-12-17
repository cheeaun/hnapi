# hnapi

Unofficial Hacker News API. Hosted on Cloudflare.

Small note: this is a rewrite of [node-hnapi](https://github.com/cheeaun/node-hnapi) and [node-hnapi-helper](https://github.com/cheeaun/node-hnapi-helper).

## API

All responses are JSON with CORS enabled (`Access-Control-Allow-Origin: *`) and cached for 15 minutes (`Cache-Control: public, max-age=900, s-maxage=450, stale-while-revalidate=600`). Upstream errors return status 200 with `{"error":"..."}` and `Cache-Control: no-store`.

### Feeds

| Endpoint | Returns |
| --- | --- |
| `GET /news` | Front page (top stories), 30 per page |
| `GET /news2` | Same as `/news?page=2` |
| `GET /newest` | Newest stories |
| `GET /show` | Show HN stories |
| `GET /ask` | Ask HN stories |
| `GET /jobs` | Job stories |
| `GET /best` | Best stories |

Query params: `?page=1..10` (invalid or out-of-range values are clamped; query params on `/news2` are ignored).

Each item in the array has the fields:

```json
{
  "id": 50927980,
  "title": "Example story",
  "points": 1249,
  "user": "pg",
  "time": 1797099074,
  "time_ago": "7 hours ago",
  "comments_count": 497,
  "type": "link",
  "url": "https://example.com/",
  "domain": "example.com"
}
```

- `type` is `link`, `ask`, `job`, `poll`, etc. Stories with a local `item?id=...` URL and an `Ask` title are typed `ask`.
- Job posts have `points` and `user` set to `null`.
- Stories without an external URL use `"url": "item?id=..."` and omit `domain`.

### Scraped feeds

| Endpoint | Returns |
| --- | --- |
| `GET /shownew` | Show HN newest, scraped from the HN site |
| `GET /active` | Active stories, scraped from the HN site |
| `GET /noobstories` | New stories by new users, scraped from the HN site |
| `GET /newcomments` | Latest comments, scraped from the HN site |

These return 30 items. Story fields are the same as feeds except `id` is a string, `time` is omitted, and `time_ago` comes from the HN page. `/newcomments` returns comment objects with `id` (string), `level`, `user`, `time_ago`, `content` (HTML), and nested `comments`. Query params are ignored.

Example request: `GET /active`

```json
[
  {
    "id": "50927814",
    "title": "Example story",
    "url": "item?id=50927814",
    "domain": null,
    "points": 1451,
    "user": "pupppet",
    "time_ago": "8 hours ago",
    "comments_count": 655,
    "type": "ask"
  }
]
```

### Item

`GET /item/:id`

Returns a story or comment with nested comments. Polls include a `poll` array of `{ "item": "...", "points": 123 }`.

```json
{
  "id": 8863,
  "title": "Example story",
  "points": 111,
  "user": "pg",
  "time": 1208283537,
  "time_ago": "18 years ago",
  "type": "link",
  "content": "<p>Optional text content",
  "url": "https://example.com/",
  "domain": "example.com",
  "comments": [
    {
      "id": 2921983,
      "level": 0,
      "user": "norvig",
      "time": 1208283537,
      "time_ago": "18 years ago",
      "content": "<p>Comment HTML",
      "comments": []
    }
  ],
  "comments_count": 1
}
```

- `level` starts at `0` and increases for nested replies.
- Deleted comments have `"content": "[deleted]"`; `deleted` and `dead` are present only when true.
- Missing items return `{"error":"Item <id> not found"}` with status 200.

Example request: `GET /item/8863`

### Metadata and static

| Endpoint | Returns |
| --- | --- |
| `GET /` | API metadata (name, description, version, URLs, runtime) |
| `GET /favicon.ico` | `204 No Content` |
| `GET /robots.txt` | `User-agent: *\nDisallow: /` |

Unknown paths, unsupported methods, and trailing slashes return `404` with Express-style HTML (`Cannot GET /path`). `OPTIONS` returns `204` with CORS headers.

```sh
curl "$API_URL/news?page=2"
curl "$API_URL/item/1"
```

## Development

Requires Node.js 22+.

```sh
npm install
npm run dev       # local server
npm run check     # typecheck + tests
npm run deploy    # deploy
```

## License

MIT
