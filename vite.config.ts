import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { design } from './scripts/design.ts';

// Relative base: the build runs from any folder, a sub-path or a sandboxed frame.
export default defineConfig({
  base: './',
  plugins: [design({ selectors: { paper: '.paper' } }), react()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        manualChunks: (id) => (id.includes('node_modules/three') ? 'three' : id.includes('node_modules') ? 'vendor' : undefined),
      },
    },
  },
});
