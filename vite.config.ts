import { defineConfig, type Plugin } from 'vite';
import { handleApiRequest } from './src/lib/api-handler';
import { bridgeToWebHandler, isApiRoute } from './src/lib/node-bridge';
import { SECURITY_HEADERS } from './src/lib/security-headers';

function pageStructureApiPlugin(): Plugin {
  return {
    name: 'page-structure-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!isApiRoute(req.url)) return next();
        void bridgeToWebHandler(req, res, handleApiRequest);
      });
    },
  };
}

export default defineConfig({
  plugins: [pageStructureApiPlugin()],
  // Same headers as production, so CSP problems show up during development.
  server: { headers: SECURITY_HEADERS },
  preview: { headers: SECURITY_HEADERS },
  css: {
    postcss: {
      plugins: [],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
});
