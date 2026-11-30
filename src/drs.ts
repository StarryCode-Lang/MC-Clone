/* 我的世界 — 网页版
 * 动态分辨率（DRS）+ 90fps 帧时间守门
 *
 * 目标：输出始终保持窗口/显示尺寸（2560×1440 等），内部渲染分辨率按帧时间自适应，
 * 保证帧时间守住「显示周期 / 11.1ms(@90fps)」这条预算线——即"任何情况都不抖不卡"。
 *
 * 判定依据：显示周期由窗口内最小帧间隔估计（空闲帧 = 垂直同步间隔）；预算 = max(11.11ms, 显示周期 + 0.3ms)。
 * 降档：p50 超预算 8% 或 p90 超预算 50%（抖动/双周期帧）→ 立即降 8%；
 * 升档：p90 < 预算 95% 且连续 4 个窗口达标（含 60 帧冷却）→ 升 3%。
 * 只在窗口边界应用（每次 ≤ 一次），避免每帧 setPixelRatio 反复重配后台缓冲导致频闪。
 * ?drs=0 关闭（对照实验/诊断用）。
 */
import { params, renderScale, _setRenderScale } from './config';

/** 目标帧率（用户口径：2K@90） */
export const DRS_TARGET_FPS = 90;
/** 单帧预算（毫秒） */
const TARGET_MS = 1000 / DRS_TARGET_FPS;
/** 分辨率倍率下限：2K 输出的 0.55×（约 1408×792），再低画质肉眼可辨 */
const MIN_SCALE = 0.55;
const WINDOW = 72;              // 判定窗口（帧）
const EVAL_EVERY = 12;          // 每 12 帧做一次窗口判定
const STEP_DOWN = 0.08, STEP_UP = 0.03;
const COOLDOWN_DOWN = 24, COOLDOWN_UP = 60; // 两次同向调整之间的最小帧间隔
const WARMUP = 240;             // 启动/读档后的着色器编译与首次铺块尖峰不计入判定（约 2.7s@90）

export const drsEnabled = params.get('drs') !== '0';

let _displayMs = 16.7;          // 显示周期估计（EMA）
let _budgetMs = TARGET_MS;
let _p50 = 0, _p90 = 0, _p99 = 0;
let _frames = 0, _win = 0, _bad = 0, _good = 0, _lastChange = -1e9;
let _warm = WARMUP;
const _ring: number[] = [];
const _sorted: number[] = [];

/** 当前内部渲染倍率（1 = 窗口原始分辨率） */
export function drsScale(): number { return renderScale; }
/** 当前预算（毫秒）/ 最近窗口分位数（诊断与探针取证） */
export function drsState() {
  return { scale: renderScale, budgetMs: _budgetMs, displayMs: _displayMs, p50: _p50, p90: _p90, p99: _p99, enabled: drsEnabled };
}

function _apply(next: number): void {
  _lastChange = _frames;
  _setRenderScale(next);
  const el = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>).__mcDrs as Record<string, unknown> | undefined : undefined;
  if (el) el.scale = renderScale;
}

/** 降档请求（外部可直接触发，如切图/读档后已知会掉帧） */
export function drsRequestLower(steps = 1): void {
  if (!drsEnabled) return;
  for (let i = 0; i < steps; i++) _apply(Math.max(MIN_SCALE, renderScale - STEP_DOWN));
}

/** 每帧调用：frameMs = 本帧实际帧时间（毫秒） */
export function drsFrame(frameMs: number): void {
  if (!drsEnabled) return;
  _frames++;
  _ring.push(frameMs);
  if (_ring.length > WINDOW) _ring.shift();
  if (_warm > 0) { _warm--; return; }
  if ((_frames % EVAL_EVERY) !== 0 || _ring.length < 24) return;

  _sorted.length = 0;
  for (let i = 0; i < _ring.length; i++) _sorted.push(_ring[i]);
  _sorted.sort((a, b) => a - b);
  const n = _sorted.length;
  _p50 = _sorted[(n * 0.5) | 0];
  _p90 = _sorted[Math.min(n - 1, (n * 0.9) | 0)];
  _p99 = _sorted[Math.min(n - 1, (n * 0.99) | 0)];
  // 显示周期：窗口内最小帧间隔 → 垂直同步间隔（夹在 60Hz~240Hz 的合理区间）。
  // 用 p05 而非 min：单个超快帧（无 vsync 的后台标签页）不能把周期估成 6ms。
  const periodGuess = Math.min(17, Math.max(6.0, _sorted[(n * 0.05) | 0] * 1.02));
  _displayMs = _displayMs * 0.7 + periodGuess * 0.3;
  // 目标：守住显示周期（90Hz=11.1ms / 120Hz=8.3ms / 144Hz=6.9ms）。
  // 慢屏（60Hz）时不可能到 90fps，仍按 11.1ms 口径守门（等价于"尽量不丢帧"）。
  _budgetMs = Math.max(TARGET_MS, _displayMs + 0.3);

  const overshoot = _p50 > _budgetMs * 1.10;
  // 抖动：p90 越过 1.6× 预算 = 持续性的半帧级抖动（单帧尖峰不降档，避免一个 GC 就把画质砸到底）
  const hitch = _p90 > _budgetMs * 1.6;
  if (overshoot || hitch) {
    _good = 0;
    _bad++;
    if (_bad >= 3 && (_frames - _lastChange) >= COOLDOWN_DOWN && renderScale > MIN_SCALE + 1e-6) {
      _bad = 0;
      // 严重越线（p50 已超预算 1.45 倍）一次降两档，尽快回到预算内
      const steps = overshoot && _p50 > _budgetMs * 1.45 ? 2 : 1;
      _apply(Math.max(MIN_SCALE, renderScale - STEP_DOWN * steps));
    }
  } else {
    _bad = 0;
    // 升档：p90 已回到「准时」（帧量化在显示周期上，所以不能要求 p90 低于预算本身）
    if (_p90 < _budgetMs * 1.03) {
      _good++;
      if (_good >= 5 && (_frames - _lastChange) >= COOLDOWN_UP && renderScale < 1 - 1e-6) {
        _good = 0;
        _apply(Math.min(1, renderScale + STEP_UP));
      }
    } else _good = 0;
  }
  if (typeof window !== 'undefined') {
    const s = (window as unknown as Record<string, unknown>).__mcDrs as Record<string, unknown> | undefined;
    if (s) { s.scale = renderScale; s.budgetMs = _budgetMs; s.displayMs = _displayMs; s.p50 = _p50; s.p90 = _p90; s.p99 = _p99; }
  }
}
