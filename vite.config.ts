import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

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
      proxy: {
        // Optional AI track: lets the browser reach a local OpenAI-compatible
        // gateway (FreeLLMAPI) without CORS. The base game never calls it.
        // Set FREELLMAPI_URL in `.env.local` to point at your gateway.
        // The target is the gateway root WITHOUT `/v1` (the browser calls
        // `/llm/v1/...`). The provider key is added here, on the server side,
        // so it never ends up in the browser bundle. Never use a VITE_ variable.
        '/llm': {
          target: env.AI_PROVIDER_URL || env.FREELLMAPI_URL || 'http://localhost:3001',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/llm/, ''),
          ...(env.AI_API_KEY ? { headers: { Authorization: `Bearer ${env.AI_API_KEY}` } } : {}),
        },
      },
    },
    build: {
      target: 'es2022',
      assetsInlineLimit: 0,
    },
  };
});
