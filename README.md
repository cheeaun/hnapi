# hnapi

Unofficial Hacker News API. Hosted on Cloudflare.

Small note: this is a rewrite of [node-hnapi](https://github.com/cheeaun/node-hnapi) and [node-hnapi-helper](https://github.com/cheeaun/node-hnapi-helper).

## API

| Endpoint | Returns |
| --- | --- |
| `/news`, `/news2`, `/newest`, `/show`, `/ask`, `/jobs`, `/best` | 30 stories per page; `?page=1..10` |
| `/item/:id` | Story/item with nested comments and polls |
| `/` | API metadata |
| `/favicon.ico`, `/robots.txt` | Static |

- CORS enabled (`Access-Control-Allow-Origin: *`)
- API docs: [wiki](https://github.com/cheeaun/hnapi/wiki/API-Documentation)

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
