import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const require = createRequire(import.meta.url);

/**
 * The number-plate reader's files (Tesseract's worker, its SIMD + LSTM WebAssembly core and the
 * English model), served from our own site under ocr/ instead of a CDN. They load only when someone
 * scans a plate.
 */
const OCR_FILES: Record<string, string> = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
};

function ocrFiles(): Plugin {
  return {
    name: 'parkpulse-ocr-files',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.match(/\/ocr\/([^/?]+)/)?.[1];
        const source = name ? OCR_FILES[name] : undefined;
        if (!source) return next();
        res.setHeader(
          'Content-Type',
          name!.endsWith('.js') ? 'text/javascript' : 'application/gzip',
        );
        res.end(readFileSync(require.resolve(source)));
      });
    },
    generateBundle() {
      for (const [name, source] of Object.entries(OCR_FILES)) {
        this.emitFile({
          type: 'asset',
          fileName: `ocr/${name}`,
          source: readFileSync(require.resolve(source)),
        });
      }
    },
  };
}

// Served from https://<user>.github.io/parkpulse/ on GitHub Pages.
export default defineConfig({
  base: '/parkpulse/',
  plugins: [react(), ocrFiles()],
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
    // Whole pages render in jsdom; under a full parallel run some need more than the 5 s default.
    testTimeout: 20_000,
  },
});
