import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 8765, strictPort: true },
  preview: { port: 8765, strictPort: true },
  build: {
    target: 'es2022',
    // 保留清晰错误堆栈；体积交给压缩
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: { three: ['three'] },
      },
    },
  },
});
