/* 渲染器启动边界。
 * renderer.ts 只负责场景与后端对象；这里负责异步初始化状态、失败提示和兼容重试。
 */
import { renderer } from './render';
import { initializeWithRecovery } from './async_recovery';
import { installRenderObjectPatch, renderObjectPatchLevel } from './three_ro_patch';

export const rendererState = { ready: false };

function showRendererError(): void {
  const old = document.getElementById('rendererError');
  if (old) old.remove();
  const panel = document.createElement('div');
  panel.id = 'rendererError';
  panel.style.cssText = 'position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;background:#10131c;color:#fff;text-align:center;font:16px system-ui,sans-serif;';
  const title = document.createElement('strong');
  const detail = document.createElement('span');
  const retry = document.createElement('button');
  const english = document.documentElement.lang === 'en';
  title.textContent = english ? 'Graphics initialization failed' : '图形渲染初始化失败';
  detail.textContent = english ? 'Try the WebGL2 fallback or reload the page.' : '可以尝试 WebGL2 兼容模式，或刷新页面。';
  retry.textContent = english ? 'Try WebGL2 fallback' : '尝试 WebGL2 兼容模式';
  retry.style.cssText = 'padding:10px 16px;border:1px solid #7d8cff;border-radius:6px;background:#28336f;color:#fff;cursor:pointer;font:inherit;';
  retry.addEventListener('click', () => {
    const url = new URL(location.href);
    url.searchParams.set('gl2', '1');
    location.href = url.href;
  });
  panel.append(title, detail, retry);
  document.body.appendChild(panel);
}

export function startRenderer(): void {
  void initializeWithRecovery(rendererState, () => renderer.init(), (status) => {
    globalThis.__rendererState = status;
    if (status !== 'ready') return;
    // init 之后、首次渲染之前安装 three RenderObject 生命周期补丁（见 three_ro_patch.ts）。
    // ?ropatch=0 关闭（= 基线行为），1 只迁移 dispose 监听器，2（默认）额外在几何释放时摘除 RenderObject。
    const level = renderObjectPatchLevel(new URLSearchParams(location.search).get('ropatch'));
    const installed = installRenderObjectPatch(renderer, level);
    (globalThis as Record<string, unknown>).__mcRoPatch = { level, installed };
  }, (e) => {
    console.warn('[renderer] init 失败:', e);
    showRendererError();
  });
}
