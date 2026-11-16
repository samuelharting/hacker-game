import { defineConfig, loadEnv, type Plugin } from 'vite';
import { ghostMiddleware } from './server/ghostApi';

// Optional real-AI ghost: /api/ghost runs inside the dev/preview server.
// OPENROUTER_API_KEY is read here, server-side only. It is NOT VITE_-prefixed and
// never passed to `define`, so it can't end up in the browser bundle. Never log it.
function ghostApi(mode: string): Plugin {
  const make = () => {
    const env = loadEnv(mode, process.cwd(), '');
    return ghostMiddleware({ apiKey: env.OPENROUTER_API_KEY || undefined, model: env.OPENROUTER_MODEL || undefined, fetchImpl: (url, init) => fetch(url, init) });
  };
  return {
    name: 'undercity-ghost-api',
    configureServer(server) { server.middlewares.use('/api/ghost', make()); },
    configurePreviewServer(server) { server.middlewares.use('/api/ghost', make()); },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [ghostApi(mode)],
}));
