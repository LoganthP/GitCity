import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  // Read VITE_* variables from the repository-root .env (only VITE_-prefixed keys reach the bundle).
  envDir: '../../',
  server: {
    port: 5173,
    proxy: {
      '/api': {
        // Same PORT the API server reads, so changing it in .env moves both ends.
        target: `http://127.0.0.1:${loadEnv(mode, repoRoot, 'PORT').PORT || 8080}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Left to the bundler: these belong to the lazily loaded PostEffects chunk.
          if (/node_modules\/(postprocessing|n8ao|@react-three\/postprocessing|maath)\//.test(id)) {
            return undefined;
          }
          if (id.includes('node_modules/three') || id.includes('@react-three')) {
            return 'three-vendor';
          }
          if (id.includes('node_modules/recharts')) {
            return 'charts-vendor';
          }
          if (id.includes('node_modules/framer-motion')) {
            return 'motion-vendor';
          }
          if (id.includes('node_modules/react')) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
}));
