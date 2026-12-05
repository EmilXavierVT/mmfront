import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  preview: {
    allowedHosts: [
      'morgendagensmaaltid.dk',
      'www.morgendagensmaaltid.dk',
    ],
  },
  server: {
    proxy: {
      '/api': {
        target: 'https://morgendagens.project-ice.dk',
        changeOrigin: true,
        secure: true,
        configure(proxy) {
          proxy.on('proxyReq', (proxyRequest, request) => {
            const host = request.headers.host || '';
            // Trust this local UI while preserving checks for other browser origins.
            if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
              && request.headers.origin === `http://${host}`) {
              proxyRequest.setHeader('Origin', 'https://morgendagens.project-ice.dk');
            }
          });
        },
      },
    },
  },
})
