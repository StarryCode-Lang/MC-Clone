#!/usr/bin/env node
// 设备独占锁（Device-Under-Test lock）。
// 目的：正式性能测量期间，整台机器只能有一个测量负责人。
// 用 mkdir 的原子性做互斥（Windows/POSIX 行为一致），用 mtime + ttl 处理持有者崩溃。
//
// 用法：
//   node tools/dut_lock.mjs acquire --owner B [--ttl 5400] [--purpose "24 格矩阵"] [--wait 0]
//   node tools/dut_lock.mjs status
//   node tools/dut_lock.mjs release --owner B
//   node tools/dut_lock.mjs heartbeat --owner B     # 长时间测量时续期
// 退出码：0 成功/可获取；2 被他人占用；1 参数或状态错误。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCK_DIR = path.join(ROOT, 'test', '.locks', 'dut');
const META = path.join(LOCK_DIR, 'owner.json');

function readMeta() {
  try { return JSON.parse(fs.readFileSync(META, 'utf8')); } catch { return null; }
}

function alive(m) {
  if (!m) return false;
  const ttl = Number(m.ttl || 3600) * 1000;
  return Date.now() - Number(m.at || 0) < ttl;
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const cmd = process.argv[2];

if (cmd === 'acquire') {
  const owner = arg('owner', 'anon');
  const ttl = arg('ttl', '3600');
  const purpose = arg('purpose', '');
  const waitSec = Number(arg('wait', '0'));
  const deadline = Date.now() + waitSec * 1000;

  for (;;) {
    // 先看是否已被他人有效持有
    const m = readMeta();
    if (m && m.owner !== owner && alive(m)) {
      if (Date.now() >= deadline) {
        console.log(`[dut] BUSY by ${m.owner} (purpose=${m.purpose || '-'}, age=${Math.round((Date.now() - m.at) / 1000)}s, ttl=${m.ttl}s)`);
        process.exit(2);
      }
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    try {
      fs.mkdirSync(LOCK_DIR, { recursive: false });
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      // 已存在：若是自己的锁或已过期，清掉重来
      const cur = readMeta();
      if (cur && cur.owner !== owner && alive(cur)) {
        if (Date.now() >= deadline) {
          console.log(`[dut] BUSY by ${cur.owner}`);
          process.exit(2);
        }
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }
      try { fs.rmSync(LOCK_DIR, { recursive: true, force: true }); } catch { /* 竞争下重试 */ }
      continue;
    }
    fs.writeFileSync(META, JSON.stringify({ owner, purpose, ttl: Number(ttl), at: Date.now(), pid: process.pid }, null, 2));
    console.log(`[dut] ACQUIRED by ${owner} (ttl=${ttl}s)`);
    process.exit(0);
  }
} else if (cmd === 'release') {
  const owner = arg('owner', 'anon');
  const m = readMeta();
  if (!m) { console.log('[dut] FREE (no lock)'); process.exit(0); }
  if (m.owner !== owner) { console.log(`[dut] REFUSED: held by ${m.owner}`); process.exit(1); }
  fs.rmSync(LOCK_DIR, { recursive: true, force: true });
  console.log(`[dut] RELEASED by ${owner}`);
  process.exit(0);
} else if (cmd === 'heartbeat') {
  const owner = arg('owner', 'anon');
  const m = readMeta();
  if (!m || m.owner !== owner) { console.log('[dut] NOT OWNER'); process.exit(1); }
  fs.writeFileSync(META, JSON.stringify({ ...m, at: Date.now() }, null, 2));
  console.log('[dut] heartbeat ok');
  process.exit(0);
} else if (cmd === 'status') {
  const m = readMeta();
  if (!m) { console.log('[dut] FREE'); process.exit(0); }
  const age = Math.round((Date.now() - m.at) / 1000);
  console.log(`[dut] ${alive(m) ? 'HELD' : 'STALE'} owner=${m.owner} purpose=${m.purpose || '-'} age=${age}s ttl=${m.ttl}s`);
  process.exit(alive(m) ? 0 : 0);
} else {
  console.log('usage: dut_lock.mjs acquire|release|heartbeat|status [--owner X] [--ttl S] [--wait S] [--purpose text]');
  process.exit(1);
}