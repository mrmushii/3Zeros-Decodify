import { proxyLlm } from '../_lib/llmProxy.js';

// Vercel function behind the `/llm/*` rewrite in vercel.json. Env vars are set in the Vercel dashboard.
const env = () => ({
  AI_API_KEY: process.env.AI_API_KEY,
  AI_PROVIDER_URL: process.env.AI_PROVIDER_URL,
  AI_MODEL: process.env.AI_MODEL,
  AI_TTS_MODEL: process.env.AI_TTS_MODEL,
});

export function GET(request: Request): Promise<Response> {
  return proxyLlm(request, env());
}

export function POST(request: Request): Promise<Response> {
  return proxyLlm(request, env());
}
