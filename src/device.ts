/* 设备能力判断集中在这里，避免桌面键鼠和触控入口各自做不一致的猜测。 */
const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;

export const TOUCH_OVERRIDE = params?.get('touch') === '1';
export const IS_TOUCH_DEVICE = typeof window !== 'undefined' && (
  TOUCH_OVERRIDE ||
  (navigator.maxTouchPoints > 0 && window.matchMedia?.('(pointer: coarse)').matches === true)
);
