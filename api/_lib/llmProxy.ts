/**
 * The only door from the browser to the AI provider, shared by the Vercel
 * function (api/llm/[...path].ts) and the Vite dev server (vite.config.ts).
 *
 * The endpoint is public, so it spends our quota for anyone who finds it.
 * It therefore forwards only three exact routes, rebuilds every request body
 * from allowlisted fields, forces the model, and caps output size. The key is
 * read from server env and never returned.
 */

export interface ProxyEnv {
  AI_API_KEY?: string;
  /** Provider root without /v1, e.g. https://api.groq.com/openai */
  AI_PROVIDER_URL?: string;
  AI_MODEL?: string;
  AI_TTS_MODEL?: string;
}

const MAX_BODY_BYTES = 16_000;
const MAX_MESSAGE_CHARS = 4000;
const MAX_TOKENS = 300;
const MAX_TTS_CHARS = 200;
const TTS_VOICES = new Set(['troy', 'austin', 'daniel', 'autumn', 'diana', 'hannah']);
const DEFAULT_TTS_MODEL = 'canopylabs/orpheus-v1-english';

type Route = 'models' | 'chat' | 'speech';

function json(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/** `/llm/v1/x` or `/api/llm/v1/x` to a route, or null. Exact match only. */
export function routeOf(method: string, pathname: string): Route | null {
  const path = pathname.replace(/^\/(?:api\/)?llm\//, '');
  if (method === 'GET' && path === 'v1/models') return 'models';
  if (method === 'POST' && path === 'v1/chat/completions') return 'chat';
  if (method === 'POST' && path === 'v1/audio/speech') return 'speech';
  return null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Rebuild a chat body from allowlisted fields. Returns an error string if it is not acceptable. */
export function chatBody(raw: unknown, model: string): Record<string, unknown> | string {
  if (!isRecord(raw) || !Array.isArray(raw.messages)) return 'messages required';
  const messages = raw.messages;
  if (messages.length < 1 || messages.length > 2) return 'one or two messages';
  const clean = [];
  for (const m of messages) {
    if (!isRecord(m) || (m.role !== 'system' && m.role !== 'user')) return 'bad message';
    if (typeof m.content !== 'string' || m.content.length > MAX_MESSAGE_CHARS) return 'bad message';
    clean.push({ role: m.role, content: m.content });
  }
  const t = typeof raw.temperature === 'number' ? raw.temperature : 0.7;
  return { model, messages: clean, temperature: Math.min(Math.max(t, 0), 1.2), max_tokens: MAX_TOKENS };
}

export function speechBody(raw: unknown, model: string): Record<string, unknown> | string {
  if (!isRecord(raw) || typeof raw.input !== 'string') return 'input required';
  if (raw.input.length < 1 || raw.input.length > MAX_TTS_CHARS) return 'input too long';
  const voice = typeof raw.voice === 'string' && TTS_VOICES.has(raw.voice) ? raw.voice : 'troy';
  return { model, input: raw.input, voice, response_format: 'wav' };
}

export async function proxyLlm(request: Request, env: ProxyEnv): Promise<Response> {
  const route = routeOf(request.method, new URL(request.url).pathname);
  if (!route) return json(404, 'not found');
  if (!env.AI_API_KEY || !env.AI_PROVIDER_URL) return json(503, 'ai not configured');

  const base = env.AI_PROVIDER_URL.replace(/\/+$/, '');
  const auth = { authorization: `Bearer ${env.AI_API_KEY}` };

  try {
    if (route === 'models') {
      // Only a liveness answer: the client needs "JSON and 200", not the list.
      const up = await fetch(`${base}/v1/models`, { headers: auth });
      return up.ok ? new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }) : json(502, 'upstream');
    }

    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json(413, 'too large');
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return json(400, 'bad json');
    }

    const body =
      route === 'chat'
        ? chatBody(raw, env.AI_MODEL || 'openai/gpt-oss-20b')
        : speechBody(raw, env.AI_TTS_MODEL || DEFAULT_TTS_MODEL);
    if (typeof body === 'string') return json(400, body);

    const path = route === 'chat' ? 'v1/chat/completions' : 'v1/audio/speech';
    const up = await fetch(`${base}/${path}`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!up.ok) return json(502, `upstream ${up.status}`);
    return new Response(up.body, {
      status: 200,
      headers: { 'content-type': up.headers.get('content-type') ?? 'application/octet-stream', 'cache-control': 'no-store' },
    });
  } catch {
    return json(502, 'upstream unreachable');
  }
}
