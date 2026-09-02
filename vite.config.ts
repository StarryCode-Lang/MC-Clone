import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 8765, strictPort: true },
  preview: { port: 8765, strictPort: true },
  build: {
    target: 'es2022',
  },
});
