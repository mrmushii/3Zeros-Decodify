import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatBody, proxyLlm, routeOf, speechBody } from '../../api/_lib/llmProxy';

const env = { AI_API_KEY: 'k', AI_PROVIDER_URL: 'https://p.example/openai', AI_MODEL: 'm' };

describe('llm proxy', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('allows only three exact routes', () => {
    expect(routeOf('GET', '/llm/v1/models')).toBe('models');
    expect(routeOf('POST', '/api/llm/v1/chat/completions')).toBe('chat');
    expect(routeOf('POST', '/llm/v1/audio/speech')).toBe('speech');
    expect(routeOf('POST', '/llm/v1/embeddings')).toBeNull();
    expect(routeOf('POST', '/llm/v1/../v1/chat/completions')).toBeNull();
    expect(routeOf('GET', '/llm/v1/chat/completions')).toBeNull();
  });

  it('rebuilds the chat body: forced model, capped tokens, extra fields dropped', () => {
    const body = chatBody(
      { model: 'expensive', stream: true, n: 9, tools: [], temperature: 5, messages: [{ role: 'user', content: 'hi' }] },
      'm',
    );
    expect(body).toEqual({ model: 'm', messages: [{ role: 'user', content: 'hi' }], temperature: 1.2, max_tokens: 300 });
    expect(chatBody({ messages: [{ role: 'assistant', content: 'x' }] }, 'm')).toBeTypeOf('string');
    expect(chatBody({ messages: [1, 2, 3] }, 'm')).toBeTypeOf('string');
  });

  it('limits speech input and voice', () => {
    expect(speechBody({ input: 'x'.repeat(201) }, 't')).toBeTypeOf('string');
    expect(speechBody({ input: 'hey', voice: 'evil' }, 't')).toMatchObject({ voice: 'troy', model: 't' });
  });

  it('answers 503 when unconfigured, and never forwards client headers', async () => {
    const off = await proxyLlm(new Request('http://x/llm/v1/models'), {});
    expect(off.status).toBe(503);

    const fetchMock = vi.fn(async () => new Response('{"choices":[]}', { headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const req = new Request('http://x/llm/v1/chat/completions', {
      method: 'POST',
      headers: { cookie: 'secret=1', authorization: 'Bearer client' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    });
    const res = await proxyLlm(req, env);
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://p.example/openai/v1/chat/completions');
    expect(init.headers).toEqual({ authorization: 'Bearer k', 'content-type': 'application/json' });
  });
});
