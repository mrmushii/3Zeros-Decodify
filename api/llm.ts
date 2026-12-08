import { proxyLlm } from './_lib/llmProxy.js';

// Vercel function. vercel.json rewrites `/llm/<path>` to `/api/llm?path=<path>`,
// so one plain function serves every route (no framework catch-all routing needed).
// Env vars are set in the Vercel dashboard.
const env = () => ({
  AI_API_KEY: process.env.AI_API_KEY,
  AI_PROVIDER_URL: process.env.AI_PROVIDER_URL,
  AI_MODEL: process.env.AI_MODEL,
  AI_TTS_MODEL: process.env.AI_TTS_MODEL,
});

function handle(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.searchParams.get('path') ?? url.pathname.replace(/^\/(?:api\/)?llm\/?/, '');
  const forwarded = new Request(new URL(`/llm/${path}`, url.origin), {
    method: request.method,
    body: request.method === 'POST' ? request.body : undefined,
    // @ts-expect-error Node's fetch needs this to stream a request body.
    duplex: 'half',
  });
  return proxyLlm(forwarded, env());
}

export function GET(request: Request): Promise<Response> {
  return handle(request);
}

export function POST(request: Request): Promise<Response> {
  return handle(request);
}
