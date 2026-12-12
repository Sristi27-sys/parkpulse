import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Served from https://<user>.github.io/parkpulse/ on GitHub Pages.
export default defineConfig({
  base: '/parkpulse/',
  plugins: [react()],
  server: { port: 5173 },
  build: {
    rolldownOptions: {
      output: {
        // Long-lived vendor chunks: app releases do not invalidate the large libraries in browser caches.
        // Recharts is deliberately not a group: only the lazy Analytics page imports it, so it stays in
        // that page's chunk (a group would also capture its React/Redux dependencies and load up front).
        codeSplitting: {
          groups: [
            {
              name: 'konva',
              test: /node_modules[\\/](konva|react-konva|react-reconciler|its-fine)[\\/]/,
              priority: 2,
            },
            { name: 'mui', test: /node_modules[\\/](@mui|@emotion|@popperjs)[\\/]/, priority: 1 },
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-redux|@reduxjs|redux|immer|reselect)[\\/]/,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // Playwright's end-to-end tests live in e2e/ and run with `npm run test:e2e`.
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
