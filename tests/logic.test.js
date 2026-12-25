// 逻辑层测试：在 Node 里用极简的假 DOM 运行抽抽乐脚本，验证备份校验、转义与存储失败提示
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const html = fs.readFileSync(process.argv[2], "utf8");
const script = html.slice(html.indexOf("<script>") + 8, html.lastIndexOf("</script>"));
const instrumented = script.replace(/\}\)\(\);\s*$/, "globalThis.__t = { ballPool, cropMinScale, sanitizeCrop, cropSourceRect, cropBounds, cropFit, CROP_MAX, WHEEL_WIN, FLIP_WIN, sanitizeState, backupData, cssUrl, storage, imageStore, storeInlineImages, restoreFromText, renderGroup, renderHistory, renderItemsList, get state() { return state; }, set state(v) { state = v; }, setCurrent(id) { currentGroupId = id; } };\n})();");
if (instrumented === script) throw new Error("instrumentation failed");

function makeEl(sel) {
  const listeners = {};
  return {
    sel, innerHTML: "", textContent: "", value: "", checked: false, disabled: false, dataset: {}, clientWidth: 0, _style: {},
    style: { setProperty() {}, removeProperty() {}, backgroundImage: "" },
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, f) { f ? this._s.add(c) : this._s.delete(c); return f; }, contains(c) { return this._s.has(c); } },
    addEventListener(n, f) { (listeners[n] = listeners[n] || []).push(f); },
    getContext() { return new Proxy({}, { get: (t, k) => (k === "canvas" ? {} : () => {}) }); },
    appendChild() {}, click() {}, focus() {}, remove() {}, select() {},
  };
}
const els = {};
const localStore = new Map();
const ctx = {
  console, JSON, Math, Date, Promise, Map, Set, Number, Array, Object, String, parseInt, parseFloat, setTimeout, clearTimeout, setInterval, clearInterval, performance, Blob, URL, Error, RegExp, File: function () {},
  localStorage: { getItem: (k) => (localStore.has(k) ? localStore.get(k) : null), setItem(k, v) { if (ctx.__quota) throw new Error("QuotaExceededError"); localStore.set(k, v); } },
  indexedDB: undefined,
  navigator: {}, location: { protocol: "file:" },
  document: { documentElement: Object.assign(makeEl("html"), { style: { setProperty() {}, removeProperty() {} }, dataset: {} }), body: { style: { backgroundImage: "", backgroundSize: "" }, appendChild() {} }, head: { appendChild() {} }, createElement: () => makeEl("created"), querySelector: (s) => (els[s] = els[s] || makeEl(s)), querySelectorAll: () => [] },
  window: { matchMedia: () => ({ matches: true, addEventListener() {} }), addEventListener() {}, devicePixelRatio: 1 },
};
ctx.window.indexedDB = undefined;
vm.createContext(ctx);
for (const file of ["crop.js", "physics.js"]) {
  vm.runInContext(fs.readFileSync(path.join(path.dirname(process.argv[2]), "web", file), "utf8"), ctx, { filename: file });
}
vm.runInContext(instrumented, ctx, { filename: "app.js" });
const t = ctx.__t;

let pass = 0, fail = 0;
const check = (name, cond, extra) => { cond ? pass++ : fail++; console.log((cond ? "PASS " : "FAIL ") + name + (cond || extra === undefined ? "" : "\n     " + extra)); };

(async () => {
  // 1. 备份校验：恶意 id / 越界权重 / 非法设置 / 非法图片类型
  const evil = {
    groups: [{ id: '"><img src=x onerror=alert(1)>', name: "  分类A  ", color: 'red;background:url(x)', items: [
      { id: "i1", text: "<b>火锅</b>", image: "data:image/svg+xml,<svg onload=alert(1)>", weight: 999, enabled: false, picked: "yes" },
      { id: "i2", text: "   ", weight: 3 }, { id: "i3", text: "寿司", image: "https://x/y.png", weight: "abc" }, null, "junk",
    ] }],
    history: [{ text: "火锅", itemId: "i1", ts: 1 }, { text: "寿司", itemId: "i3", ts: 2 }, { text: "" }, { text: 5 }, { text: "未知", itemId: "nope" }, null],
    settings: { theme: "neon", palette: "evil',", accent: "javascript:alert(1)", mode: "flip", sound: "yes", haptics: false, noRepeat: true, bgColor: "#123456", bgPattern: "nope", extra: 1 },
  };
  const s1 = t.sanitizeState(evil);
  check("分类名称去空格", s1.groups[0].name === "分类A");
  check("分类颜色非法回退默认", /^#[0-9a-f]{6}$/i.test(s1.groups[0].color), s1.groups[0].color);
  check("无效项被丢弃，保留 2 项", s1.groups[0].items.length === 2);
  const it1 = s1.groups[0].items[0];
  check("权重收敛到 1-10", it1.weight === 10 && s1.groups[0].items[1].weight === 1);
  check("enabled/picked 规范为布尔", it1.enabled === false && it1.picked === false);
  check("svg dataURL 被拒绝", it1.image === "" && s1.groups[0].items[1].image === "https://x/y.png");
  check("id 全部重新生成", !JSON.stringify(s1).includes("onerror") && it1.id !== "i1");
  check("历史 itemId 重新映射到新 id", s1.history[0].itemId === it1.id && s1.history[1].itemId === s1.groups[0].items[1].id);
  check("空历史被丢弃", s1.history.length === 3);
  const st = s1.settings;
  check("枚举设置回退默认", st.theme === "system" && st.palette === "vivid" && st.accent === "#6c8cff" && st.bgPattern === "none");
  check("合法设置保留", st.mode === "flip" && st.noRepeat === true && st.haptics === false && st.bgColor === "#123456" && st.sound === true);
  check("未知设置项不会进入 state", !("extra" in st));
  let threw = false; try { t.sanitizeState({ groups: "x" }); } catch (e) { threw = true; }
  check("结构不合法整体拒绝", threw);
  threw = false; try { t.sanitizeState({ groups: [] }); } catch (e) { threw = true; }
  check("没有有效分类时拒绝", threw);

  // 2. restoreFromText：恶意备份导入后渲染，模板中不应出现未转义的注入
  await t.restoreFromText(JSON.stringify(evil));
  const g = t.state.groups[0];
  t.setCurrent(g.id);
  t.renderGroup();
  const listHtml = ctx.document.querySelector("#itemsList").innerHTML;
  check("选项列表输出已转义", listHtml.includes("&lt;b&gt;火锅&lt;/b&gt;") && !/<b>火锅/.test(listHtml), listHtml);
  t.renderHistory();
  check("历史可渲染", ctx.document.querySelector("#historyList").innerHTML.includes("火锅"), ctx.document.querySelector("#historyList").innerHTML);
  let rejected = false;
  await t.restoreFromText("not json").catch(() => { rejected = true; });
  check("非 JSON 文件被拒绝", rejected);
  check("被拒绝后现有数据不变", t.state.groups[0] === g);

  // 3. cssUrl：单引号/括号无法跳出 CSS 字符串
  const u = t.cssUrl("a');background-image:url('https://evil");
  check("cssUrl 不含裸引号或反斜杠原字符", !/["'<>]/.test(u.slice(5, -2)), u);

  // 4. 备份导出：IndexedDB 引用还原为 dataURL
  const img = "data:image/png;base64,AAAA";
  const ref = await t.imageStore.put(img);
  check("IndexedDB 不可用时退回内联", ref === img);
  t.state.groups[0].items[0].image = "idb:ghost";
  const bd = t.backupData();
  check("失效引用导出为空图", bd.groups[0].items[0].image === "");
  check("备份含版本标记", bd.app === "chouchoule" && bd.version === 2);
  check("备份可被自身重新导入", t.sanitizeState(bd).groups[0].items.length === 2);

  // 5. 存储写入失败要提示用户
  ctx.__quota = true;
  const ok = t.storage.save();
  const toastText = ctx.document.querySelector("#toast").textContent;
  check("写入失败返回 false 并弹出提示", ok === false && toastText.includes("存储空间"), toastText);
  ctx.__quota = false;


  // ===== 1.0.4 新增：裁剪取景模型 =====
  const near = (a, b, eps) => Math.abs(a - b) < (eps || 1e-6);
  const W = t.WHEEL_WIN, F = t.FLIP_WIN, D = { scale: 1, ox: 0, oy: 0 };
  // 竖图 900x1200，scale=1：窗口为图片正中央 720x720
  check("正方形转盘下限 0.6，竖图 0.8，卡片 0.72，极窄图 1", near(t.cropMinScale(500,500,W),.6) && near(t.cropMinScale(900,1200,W),.8) && near(t.cropMinScale(900,1200,F),.72) && near(t.cropMinScale(200,1200,W),1));
  check("备份保留小于 1 的有效缩放", t.sanitizeCrop({scale:.6}).scale === .6);
  const balls = t.ballPool({items:[{enabled:true,weight:3},{enabled:true,weight:1},{enabled:false,weight:5}]});
  check("权重 3:1 对应三颗与一颗，停用项排除", balls.balls.join() === "0,0,0,1");
  const large = t.ballPool({items:Array.from({length:1000},()=>({enabled:true,weight:10}))});
  check("万球池只画 300 颗，抽取仍含全部选项", large.total === 10000 && large.balls.length === 300 && large.pool.length === 1000);
  const r1 = t.cropSourceRect(900, 1200, D, W);
  check("竖图 scale=1 取景为正中央的正方形", near(r1.sw, 720) && near(r1.sh, 720) && near(r1.sx, 90) && near(r1.sy, 240), JSON.stringify(r1));
  // scale 变大必须真的放大（取景范围变小）——旧实现里放大倍数越大取景反而越广
  const r2 = t.cropSourceRect(900, 1200, { scale: 2, ox: 0, oy: 0 }, W);
  check("竖图 scale=2 取景缩小一半（真正放大）", near(r2.sw, 360) && near(r2.sh, 360) && near(r2.sx, 270) && near(r2.sy, 420), JSON.stringify(r2));
  const sq1 = t.cropSourceRect(500, 500, D, W), sq3 = t.cropSourceRect(500, 500, { scale: 3, ox: 0, oy: 0 }, W);
  check("正方形图片也能放大（旧实现完全不变焦）", near(sq1.sw, 300) && near(sq3.sw, 100), sq1.sw + " -> " + sq3.sw);
  const sq8 = t.cropSourceRect(500, 500, { scale: 99, ox: 0, oy: 0 }, W);
  check("放大倍数上限为 8", t.CROP_MAX === 8 && near(sq8.sw, 37.5), sq8.sw);
  // 偏移上限：保证窗口始终落在图片内
  const b2 = t.cropBounds(900, 1200, 2, W);
  check("scale=2 的偏移上限", near(b2.ox, 0.9) && near(b2.oy, 1.4), JSON.stringify(b2));
  const b1 = t.cropBounds(900, 1200, 1, W);
  check("scale=1 时图片比窗口大，两个方向都能小幅移动", near(b1.ox, 0.15) && near(b1.oy, 0.4), JSON.stringify(b1));
  const ro = t.cropSourceRect(900, 1200, { scale: 2, ox: 99, oy: -99 }, W);
  check("越界的偏移被收敛到图片边缘", near(ro.ox, 0.9) && near(ro.oy, -1.4) && near(ro.sx + ro.sw, 900) && near(ro.sy, 0), JSON.stringify(ro));
  // ox/oy 表示“图片中心在舞台上的位置”（舞台半边长为单位），与放大倍数无关：同一个 ox 在不同倍数下图片中心位置不变
  const fa = t.cropSourceRect(900, 1200, { scale: 2, ox: 0.6, oy: -0.3 }, W), fb = t.cropSourceRect(900, 1200, { scale: 5, ox: 0.6, oy: -0.3 }, W);
  const fit = t.cropFit(900, 1200, W);
  check("图片中心在舞台上的位置不随放大倍数变化", near(fa.icx, 0.2) && near(fb.icx, 0.2) && near(fa.icy, 0.65) && near(fb.icy, 0.65), JSON.stringify([fa.icx, fa.icy, fb.icx, fb.icy]));
  check("换算到图片像素：偏移 = ox / (2 × 比例 × 倍数)", near(fa.sx + fa.sw / 2 - 450, 0.6 / (2 * fit * 2)) && near(fb.sx + fb.sw / 2 - 450, 0.6 / (2 * fit * 5)), (fa.sx + fa.sw / 2 - 450) + " vs " + (fb.sx + fb.sw / 2 - 450));
  // 翻牌窗口 3:4
  const rf = t.cropSourceRect(900, 1200, D, F);
  check("翻牌窗口按 3:4 取景", near(rf.sw / rf.sh, 0.75) && near(rf.sw, 648) && near(rf.sh, 864), JSON.stringify(rf));
  // 极窄长图：scale=1 时也必须盖满窗口
  const rt = t.cropSourceRect(300, 1200, D, W);
  const bt = t.cropBounds(300, 1200, 1, W);
  check("极窄长图 scale=1 也能盖满窗口且不能左右移动", near(bt.ox, 0) && near(rt.sw, 300) && rt.sx >= -1e-9, JSON.stringify(rt));
  // 随机参数下窗口始终在图片内
  let inside = true, minS = Infinity;
  for (let i = 0; i < 3000; i++) {
    const iw = 60 + Math.floor(Math.random() * 2000), ih = 60 + Math.floor(Math.random() * 2000);
    const win = Math.random() < 0.5 ? W : F;
    const r = t.cropSourceRect(iw, ih, { scale: 0.12 + Math.random() * 8, ox: (Math.random() * 2 - 1) * 8, oy: (Math.random() * 2 - 1) * 8 }, win);
    if (r.sx < -1e-6 || r.sy < -1e-6 || r.sx + r.sw > iw + 1e-6 || r.sy + r.sh > ih + 1e-6 || !(r.sw > 0) || !(r.sh > 0)) inside = false;
    minS = Math.min(minS, r.sw, r.sh);
  }
  check("3000 组随机尺寸/参数下取景窗口都在图片内", inside, "minSide=" + minS);
  const sc = t.sanitizeCrop({ scale: 99, ox: 99, oy: -99 });
  check("导入备份时裁剪参数限制最大值与偏移", sc.scale === 8 && sc.ox === 8 && sc.oy === -8, JSON.stringify(sc));
  check("缺失的裁剪参数回退默认值", JSON.stringify(t.sanitizeCrop(null)) === JSON.stringify(D) && JSON.stringify(t.sanitizeCrop({ scale: "x" })) === JSON.stringify(D));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("ERROR", e); process.exit(2); });
