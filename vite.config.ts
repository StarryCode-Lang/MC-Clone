import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/* Service Worker 缓存名注入：把本次构建的资源清单哈希写进 dist/sw.js。
 * 目的（缺陷 7.4）：SW 缓存名此前固定 'mcc-v1' → 每次部署的 hashed 资源永久滞留，
 * 缓存单调增长且旧资源永不清理。改为按构建隔离后，SW 的 activate 阶段
 * 「清理同前缀旧缓存」才能真正回收上一版资源。
 * 未被注入时（直接跑源码、未走 vite build）回退到 'dev'，保证 SW 仍可用。 */
function swBuildIdPlugin(): Plugin {
  return {
    name: 'mcc-sw-build-id',
    apply: 'build',
    closeBundle() {
      const swPath = resolve(process.cwd(), 'dist', 'sw.js');
      if (!existsSync(swPath)) return;
      const hash = createHash('sha256');
      const indexPath = resolve(process.cwd(), 'dist', 'index.html');
      if (existsSync(indexPath)) hash.update(readFileSync(indexPath));
      const src = readFileSync(swPath, 'utf8');
      if (!src.includes('__BUILD_ID__')) return;
      /* 只替换赋值处的第一处占位符：比较式里保留 '__BUILD_ID__' 字面量，
       * 否则 `BUILD_ID === '__BUILD_ID__'` 会被一起替换成恒真，缓存名退化为 'mcc-dev'。
       * 发布前可用 `Select-String dist/sw.js -Pattern mcc-v` 核对最终缓存名。 */
      writeFileSync(swPath, src.replace("'__BUILD_ID__'", `'${hash.digest('hex').slice(0, 12)}'`));
    },
  };
}

export default defineConfig({
  base: './',
  server: { port: 8765, strictPort: true },
  preview: { port: 8765, strictPort: true },
  build: {
    target: 'es2022',
    // 分包策略（缺陷 7.3）：此前单 chunk，改一行业务代码即让全部 1.7MB 资源 hash 失效。
    // 这里把体积大且极少变动的第三方库（three / three.tsl）单独切块，
    // 业务代码改动只影响自己的 chunk，缓存可复用。
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            { name: 'three-tsl', test: /node_modules[\\/]three[\\/]tsl[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [swBuildIdPlugin()],
});
