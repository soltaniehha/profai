ProfAI Chat is a ChatGPT-style app using Next.js App Router with a custom GPT API.

## Getting Started

1) Create `.env.local` and fill values:

```
GPT_API_BASE_URL=https://api.mycompany.com/v1
GPT_API_KEY=sk-...
DEFAULT_MODEL=my-gpt-model
```

2) Install dependencies and start dev server:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to use the chat.

## Custom GPT API Adapter

Server-only calls are made from `app/api/chat/route.ts` via `lib/api-client.ts`. Adjust the adapter in `lib/api-client.ts` to map your provider's request/response fields.

Expected request shape when streaming:

```json
{
  "model": "my-gpt-model",
  "messages": [{"role":"system","content":"..."},{"role":"user","content":"..."}],
  "stream": true
}
```

The upstream should return SSE with JSON per `data:` line containing a delta `{ content: "token" }` and optionally a final `[DONE]`.

## Streaming Wiring

- Client sends POST to `/api/chat` and reads SSE tokens progressively; supports Stop via `AbortController`.
- Server proxies to the provider and re-emits normalized SSE lines: `data: {"content":"..."}`.

## Persistence

Conversations are stored in `localStorage` with helpers in `lib/storage.ts`. Easy to swap to a DB later.

## Styling & UI

- Tailwind CSS with a minimal ChatGPT-like layout
- Dark mode via `next-themes`
- Markdown via `react-markdown` + `remark-gfm`; code blocks rendered with `react-syntax-highlighter` and a copy button

## Testing

Run unit tests for the SSE parser and storage:

```
npm test
```

## Deploy (Vercel)

1) Push to a Git repository
2) Import to Vercel
3) Configure env vars (`GPT_API_BASE_URL`, `GPT_API_KEY`, `DEFAULT_MODEL`)
4) Deploy

## Accessibility

The app includes roles, focus states, and keyboard handlers (Enter to send, Shift+Enter newline).
