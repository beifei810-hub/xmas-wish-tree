import { defineConfig } from 'vite';

export default defineConfig({
  base: '/xmas-wish-tree/',
  server: {
    host: '127.0.0.1',
    port: 41723,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 41723,
    strictPort: true,
  },
  build: {
    target: ['es2017', 'safari12'],
    sourcemap: false,
  },
  plugins: [
    {
      name: 'strip-mediapipe-telemetry',
      renderChunk(code) {
        if (!code.includes('odml.pa.googleapis.com')) return null;
        return code.replace(/https:\/\/odml\.pa\.googleapis\.com\/v1\/log/g, '');
      },
    },
  ],
  optimizeDeps: {
    exclude: ['@mediapipe/tasks-vision'],
  },
});
