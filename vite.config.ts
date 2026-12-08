import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { proxyLlm } from './api/_lib/llmProxy';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    // Relative base keeps the build portable: Vercel, Netlify, GitHub Pages,
    // or even opening `dist/index.html` from disk all work.
    base: './',
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5173,
      open: false,
    },
    // `/llm/*` goes through the same guarded proxy as the Vercel function
    // (api/_lib/llmProxy.ts), so dev and production behave the same. The key
    // is read here, server side, from `.env.local`. Never use a VITE_ variable.
    plugins: [
      {
        name: 'decodify-llm-proxy',
        configureServer(server) {
          server.middlewares.use('/llm', (req, res) => {
            void (async () => {
              const chunks: Buffer[] = [];
              for await (const chunk of req) chunks.push(chunk as Buffer);
              const body = req.method === 'POST' ? Buffer.concat(chunks) : undefined;
              const request = new Request(`http://localhost/llm${req.url ?? ''}`, { method: req.method, body });
              const reply = await proxyLlm(request, {
                AI_API_KEY: env.AI_API_KEY,
                AI_PROVIDER_URL: env.AI_PROVIDER_URL || env.FREELLMAPI_URL,
                AI_MODEL: env.AI_MODEL || env.VITE_AI_MODEL,
                AI_TTS_MODEL: env.AI_TTS_MODEL,
              });
              res.statusCode = reply.status;
              reply.headers.forEach((value, key) => res.setHeader(key, value));
              res.end(Buffer.from(await reply.arrayBuffer()));
            })();
          });
        },
      },
    ],
    build: {
      target: 'es2022',
      assetsInlineLimit: 0,
    },
  };
});
