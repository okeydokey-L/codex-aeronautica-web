import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    proxy: {
      '/api/invoice': {
        target: 'http://127.0.0.1:8108',
        changeOrigin: false,
      },
    },
  },
  preview: {
    proxy: {
      '/api/invoice': {
        target: 'http://127.0.0.1:8108',
        changeOrigin: false,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'vendor-three';
          }
          if (id.includes('node_modules/framer-motion')) {
            return 'vendor-motion';
          }
        },
      },
    },
  },
});
