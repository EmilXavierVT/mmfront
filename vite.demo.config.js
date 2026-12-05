import { defineConfig } from 'vite';
import baseConfig from './vite.config.js';
import { localDemoApiPlugin } from './dev/local-demo-api.mjs';

export default defineConfig(({ command, mode, isPreview }) => {
  if (command !== 'serve' || isPreview || mode !== 'demo') {
    throw new Error('Use npm run dev:demo for the local test API. Production uses vite.config.js.');
  }
  return {
    ...baseConfig,
    plugins: [...baseConfig.plugins, localDemoApiPlugin()],
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api') },
    server: { ...baseConfig.server, host: '127.0.0.1', proxy: undefined },
  };
});
