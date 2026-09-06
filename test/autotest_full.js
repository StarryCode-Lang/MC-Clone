// 只跑自动测试并输出完整 testlog（含 info）
// 已迁移到 CI 可移植版：test/run_autotest.mjs（自动发现 Chrome/Edge、自启 vite、
// 只清理自己 spawn 的进程 —— 不再 taskkill 全局 chrome.exe、不再硬编码用户路径）。
// 本文件保留为兼容入口，直接委托新实现。
import('./run_autotest.mjs');
