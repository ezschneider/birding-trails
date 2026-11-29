import { defineConfig } from 'vite';

export default defineConfig({
  base: '/birding-trails/',
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true, watch: { usePolling: true } },
  build: { target: 'es2020', chunkSizeWarningLimit: 800 },
});
