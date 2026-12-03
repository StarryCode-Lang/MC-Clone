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
const WINDOW = 120;             // 判定窗口（帧；120 帧 ≈ 1.3s@90，统计更稳、不被单次卡顿带动）
const EVAL_EVERY = 20;          // 每 20 帧做一次窗口判定
const STEP_DOWN = 0.08, STEP_UP = 0.03;
const COOLDOWN_DOWN = 24, COOLDOWN_UP = 120; // 两次同向调整之间的最小帧间隔
const WARMUP = 240;             // 启动/读档后的着色器编译与首次铺块尖峰不计入判定（约 2.7s@90）
const RECLIP_WATCH = 240;       // 升档后 240 帧内又被截断 → 该档位记为上限（约 2.7s）
const CEIL_EXPIRE = 4000;       // 上限在约 44s 无冲突后解除（允许换场景后重新爬升）

export const drsEnabled = params.get('drs') !== '0';

let _displayMs = 16.7;          // 显示周期估计（EMA）
let _budgetMs = TARGET_MS;
let _p50 = 0, _p90 = 0, _p99 = 0;
let _frames = 0, _win = 0, _bad = 0, _good = 0, _lastChange = -1e9;
let _clipN = 0, _clipSteps = 0;                  // 窗口内被截断（>1.35×预算，即吃满两个 vsync）的帧数
let _lastUpFrame = -1, _lastUpScale = 1;
let _upCeiling = 1;              // 允许升到的上限（撑不住的档位会被钉住，防止来回跳）
let _ceilAt = -1e9;
let _warm = WARMUP;
const _ring: number[] = [];
const _sorted: number[] = [];

/** 当前内部渲染倍率（1 = 窗口原始分辨率） */
export function drsScale(): number { return renderScale; }
/** 当前预算（毫秒）/ 最近窗口分位数（诊断与探针取证） */
export function drsState() {
  return { scale: renderScale, budgetMs: _budgetMs, displayMs: _displayMs, p50: _p50, p90: _p90, p99: _p99, clipRatio: _clipN / Math.max(1, _ring.length), ceiling: _upCeiling, enabled: drsEnabled };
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

/** 切换画质/后处理重建后重开自适应窗口：着色器编译尖峰不应把倍率永久钉在 0.55×。 */
export function drsResetForQuality(): void {
  if (!drsEnabled) return;
  _ring.length = 0;
  _bad = 0; _good = 0; _clipN = 0; _clipSteps = 0;
  _upCeiling = 1; _ceilAt = -1e9; _lastChange = -1e9;
  _warm = WARMUP;
  _apply(1);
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
  _clipN = 0;
  const clipLine = _budgetMs * 1.35;
  for (let i = 0; i < _ring.length; i++) { _sorted.push(_ring[i]); if (_ring[i] > clipLine) _clipN++; }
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

  const overshoot = _p50 > _budgetMs * 1.12;
  // 抖动：p50 已经贴身（>1.04 预算）且 p90 越过 1.5× 预算 = 持续性半帧抖动。
  // 单帧尖峰（一次 GC、一次远景组重建）不再触发降档——那种尖峰把分辨率砸下去后，
  // 升档条件又要求 p90 < 1.03×预算，飞起来几乎不可能满足，结果一路停在 0.55×（画面发糊）。
  const hitch = _p50 > _budgetMs * 1.04 && _p90 > _budgetMs * 1.5;
  /* 贴壁抖动（clip）：帧时间被 vsync 量化，GPU 恰好卡在预算线上时 p50 仍等于预算、
   * 但会持续有约 7%~13% 的帧被挤成两倍周期（11.1ms → 22.2ms）。这种状态下
   * p50/p90 判据全都"达标"，只有被截断帧的比例能说明 GPU 已经爆线——
   * 高速飞行时实测就是 6%~13%，静止时为 0%。所以补一条按比例的降档判据。 */
  const clipRatio = _clipN / n;
  const clipped = clipRatio >= 0.07;
  // 贴壁抖动只允许动用一档（0.08）：像素侧爆线降一档就够；再往下掉的多是上传/GC 抖动，
  // 降分辨率既治不了它，又会让画面发糊（实测会一路掉到 0.55× 并停在那里）。
  const clipOnly = clipped && !overshoot && !hitch;
  if ((overshoot || hitch || clipped) && !(clipOnly && _clipSteps >= 1)) {
    _good = 0;
    _bad++;
    // 刚升档就立刻又被截断 = 那个档位撑不住：记成上限，不再反复往回爬（避免分辨率来回跳）。
    if (_lastUpFrame >= 0 && _frames - _lastUpFrame < RECLIP_WATCH && renderScale <= _lastUpScale + 1e-6) {
      _upCeiling = Math.min(_upCeiling, _lastUpScale - 1e-6);
      _ceilAt = _frames;
    }
    if (_bad >= 3 && (_frames - _lastChange) >= COOLDOWN_DOWN && renderScale > MIN_SCALE + 1e-6) {
      _bad = 0;
      // 严重越线（p50 已超预算 1.45 倍，或被截断帧超过 15%）一次降两档，尽快回到预算内
      const steps = overshoot && _p50 > _budgetMs * 1.45 ? 2 : 1;
      if (clipOnly) _clipSteps++;
      _apply(Math.max(MIN_SCALE, renderScale - STEP_DOWN * steps));
    }
  } else {
    _bad = 0;
    // 升档：p90 已回到「准时」（帧量化在显示周期上，所以不能要求 p90 低于预算本身）
    if (_frames - _ceilAt > CEIL_EXPIRE) _upCeiling = 1;
    if (_p90 < _budgetMs * 1.03 && clipRatio < 0.01 && renderScale < _upCeiling - 1e-6) {
      _good++;
      if (_good >= 5 && (_frames - _lastChange) >= COOLDOWN_UP && renderScale < 1 - 1e-6) {
        _good = 0;
        _lastUpFrame = _frames; _lastUpScale = Math.min(1, renderScale + STEP_UP);
        _apply(_lastUpScale);
      }
    } else _good = 0;
  }
  if (typeof window !== 'undefined') {
    const s = (window as unknown as Record<string, unknown>).__mcDrs as Record<string, unknown> | undefined;
    if (s) { s.scale = renderScale; s.budgetMs = _budgetMs; s.displayMs = _displayMs; s.p50 = _p50; s.p90 = _p90; s.p99 = _p99; s.clipRatio = _clipN / Math.max(1, _ring.length); s.ceiling = _upCeiling; }
  }
}
