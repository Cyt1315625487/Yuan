const YuanCrop = (() => {
  "use strict";
  const CROP_MAX = 8, CROP_MIN_SAFE = 0.12;
  // 相对旧版 1× 的比例：缩至刚好覆盖窗口，极窄图仍以 1× 为下限。
  const cropMinScale = (iw, ih, win) => Math.max(win.w / iw, win.h / ih) / cropFit(iw, ih, win);
  const DEFAULT_CROP = { scale: 1, ox: 0, oy: 0 };
  const WHEEL_WIN = { w: 0.6, h: 0.6 };   // 转盘：转盘外接正方形，边长为舞台的 60%
  const FLIP_WIN = { w: 0.54, h: 0.72 };  // 翻牌：卡片，3:4
  const clampNum = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  // 图片在舞台上 scale=1 时的显示比例（舞台单位 / 图片像素）：尽量整张放进舞台，同时必须能盖住窗口
  const cropFit = (iw, ih, win) => Math.max(Math.min(1 / iw, 1 / ih), Math.max(win.w / iw, win.h / ih));
  // 偏移量上限：保证图片始终盖满窗口
  const cropBounds = (iw, ih, scale, win) => { const f = cropFit(iw, ih, win) * scale; return { ox: Math.max(0, iw * f - win.w), oy: Math.max(0, ih * f - win.h) }; };
  // 由裁剪参数求出图片上的取景区域。舞台边长记为 1、中心在 0.5
  function cropSourceRect(iw, ih, crop, win) {
    const c = crop || DEFAULT_CROP;
    const scale = clampNum(+c.scale || 1, cropMinScale(iw, ih, win), CROP_MAX);
    const b = cropBounds(iw, ih, scale, win);
    const ox = clampNum(+c.ox || 0, -b.ox, b.ox), oy = clampNum(+c.oy || 0, -b.oy, b.oy);
    const f = cropFit(iw, ih, win) * scale;          // 舞台单位 / 图片像素
    const icx = 0.5 - ox / 2, icy = 0.5 - oy / 2;    // 图片中心在舞台上的位置
    return { sx: (0.5 - win.w / 2 - icx) / f + iw / 2, sy: (0.5 - win.h / 2 - icy) / f + ih / 2, sw: win.w / f, sh: win.h / f, ox, oy, f, icx, icy };
  }

  return Object.freeze({ CROP_MAX, CROP_MIN_SAFE, cropMinScale, DEFAULT_CROP, WHEEL_WIN, FLIP_WIN, clampNum, cropFit, cropBounds, cropSourceRect });
})();
