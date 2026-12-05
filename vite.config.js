import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  build: {
    // Video.js is heavy and lazily imported: keep it in its own chunk so the
    // initial bundle stays small.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/video.js')) return 'videojs';
          return undefined;
        }
      }
    }
  }
});
