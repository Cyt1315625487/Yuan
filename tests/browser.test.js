// 1.0.6 浏览器端验证：裁剪手势、分类长按、翻牌、抽球、数字框与备份
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(__dirname, "shots");
fs.mkdirSync(OUT, { recursive: true });
const EDGE = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));
const PORT = 8791, DBG = 9337, URL_ = `http://localhost:${PORT}/`;
const server = http.createServer((req, res) => {
  const route = req.url.split("?")[0];
  const file = route === "/" ? "index.html" : route.slice(1);
  if (!["index.html", "web/crop.js", "web/physics.js"].includes(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": (file.endsWith("js") ? "text/javascript" : "text/html") + "; charset=utf-8", "Cache-Control": "no-store" });
  fs.createReadStream(path.join(ROOT, file)).pipe(res);
});
const PHOTO = "data:image/jpeg;base64," + fs.readFileSync(path.join(__dirname, "photo900x1200.jpg")).toString("base64");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, eps) => Math.abs(a - b) < (eps || 1e-6);
const SETTINGS = { theme: "dark", palette: "vivid", accent: "#6c8cff", bgColor: "", bgPattern: "none", mode: "wheel", sound: false, haptics: false, noRepeat: false, slowStop: true };
const mkState = (items) => ({ groups: [{ id: "g", name: "测试", color: "#ff8a5c", items }], history: [], settings: { ...SETTINGS } });
const item = (id, text, image, extra) => Object.assign({ id, text, image, weight: 1, enabled: true, picked: false, crop: { scale: 1, ox: 0, oy: 0 } }, extra || {});
(async () => {
  await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
  const profile = fs.mkdtempSync(path.join(require('os').tmpdir(), 'yuan-edge-'));
  const edge = spawn(EDGE, ["--headless=new", "--remote-debugging-port=" + DBG, "--user-data-dir=" + profile, "--no-first-run", "--disable-gpu", "--window-size=420,860", "about:blank"], { stdio: ['ignore','ignore','inherit'] });
  const exited = new Promise(resolve => edge.once('exit', resolve));
  let closeBrowser;
  let pass = 0, fail = 0; const errors = [];
  const check = (name, cond, extra) => { cond ? pass++ : fail++; console.log((cond ? "PASS " : "FAIL ") + name + (cond || extra === undefined ? "" : "\n     " + JSON.stringify(extra))); };
  try {
    let ws;
    for (let i = 0; i < 40 && !ws; i++) { try { const t = await (await fetch(`http://127.0.0.1:${DBG}/json/new?about:blank`, { method: "PUT" })).json(); ws = new WebSocket(t.webSocketDebuggerUrl); } catch (e) { await sleep(250); } }
    if (!ws) throw new Error('Edge 调试端口未就绪，请检查浏览器能否启动');
    await new Promise((r) => ws.addEventListener("open", r));
    let id = 0; const pending = new Map();
    ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } if (d.method === "Runtime.exceptionThrown") errors.push((d.params.exceptionDetails.exception || {}).description); if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push(d.params.args.map((a) => a.value).join(" ")); });
    const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    closeBrowser = () => cdp('Browser.close');
    const ev = async (expr) => { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception.description); return r.result.result.value; };
    const shot = async (name) => { const r = await cdp("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(r.result.data, "base64")); };
    await cdp("Runtime.enable"); await cdp("Page.enable");
    await cdp("Emulation.setDeviceMetricsOverride", { width: 400, height: 820, deviceScaleFactor: 2, mobile: true });
    const load = async (state) => { await cdp("Page.navigate", { url: URL_ }); await sleep(600); await ev(`localStorage.setItem("chouchoule_v1", ${JSON.stringify(JSON.stringify(state))})`); await cdp("Page.navigate", { url: URL_ }); await sleep(1200); };
    const savedCrop = async () => JSON.parse(await ev(`localStorage.getItem("chouchoule_v1")`)).groups[0].items[0].crop;
    const click = (sel) => ev(`document.querySelector('${sel}').click()`);
    const tab = async (v) => { await click(`#tabbar [data-view=${v}]`); await sleep(350); };
    const openGroup = async () => { await ev(`document.querySelector('[data-open]').click()`); await sleep(900); };
    // 转盘画布上某角度/半径处的像素（RGBA）
    const sample = (ang, rad) => ev(`(() => { const c = document.querySelector('#wheelCanvas'); const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data; const k = c.width / c.clientWidth; const R = c.width/2 - 2*k; const px = Math.round(c.width/2 + Math.cos(${ang}*Math.PI/180)*R*${rad}), py = Math.round(c.width/2 + Math.sin(${ang}*Math.PI/180)*R*${rad}); const i = (py*c.width+px)*4; return [d[i],d[i+1],d[i+2],d[i+3]]; })()`);
    const yellow = (p) => p[0] > 170 && p[1] > 170 && p[2] < 110;
    // 点击转盘上第 1 个扇区（3 个等权选项时为 0°~120°）
    const clickSector = () => ev(`(() => { const c = document.querySelector('#wheelCanvas'); const r = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent('click', { clientX: r.left + r.width*0.675, clientY: r.top + r.width*0.803, bubbles: true })); return 1; })()`);
    const ptr = (type, pid, x, y) => ev(`(() => { const c = document.querySelector('#cropCanvas'); const r = c.getBoundingClientRect(); c.dispatchEvent(new PointerEvent('${type}', { clientX: r.left + ${x}, clientY: r.top + ${y}, bubbles: true, pointerId: ${pid}, pointerType: 'touch', isPrimary: ${pid === 1} })); return 1; })()`);
    const stage = () => ev(`(() => { const c = document.querySelector('#cropCanvas'); return { W: c.clientWidth, H: c.clientHeight, S: Math.min(c.clientWidth, c.clientHeight) }; })()`);
    const editorOpen = () => ev(`!document.querySelector('#cropOverlay').classList.contains('hidden')`);
    const painted = () => ev(`(() => { const c = document.querySelector('#cropCanvas'); const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for (let i=0;i<d.length;i+=4) if (d[i] + d[i+1] + d[i+2] > 90) n++; return n / (d.length/4); })()`);
    const slider = async () => parseFloat(await ev(`document.querySelector('#cropScale').value`));

    // ---------- A. 转盘取景：放大后面部标记进入扇区（旧实现放大后取景不变/变广） ----------
    await load(mkState([item("i1", "火锅", PHOTO, { crop: { scale: 3, ox: -1.5, oy: -2.25 } }), item("i2", "寿司", ""), item("i3", "烧烤", "")]));
    await openGroup();
    const pZoom = await sample(30, 0.3);
    check("转盘扇区显示放大后对准的面部标记（黄色）", yellow(pZoom), pZoom);
    await clickSector(); await sleep(500);
    check("点击扇区打开裁剪弹层", await editorOpen());
    check("标题为「调整转盘配图」", (await ev(`document.querySelector('#cropTitle').textContent`)) === "调整转盘配图");
    const st0 = await stage();
    check("裁剪舞台占满弹层宽度（不再是 280px 小窗）", st0.W >= 396 && st0.H >= 230, st0);
    await sleep(200);
    const pt0 = await painted();
    check("舞台显示完整图片", pt0 > 0.12, pt0);
    await shot("01-crop-wheel-zoomed");
    // 黑色背景：左上角应为纯黑
    const corner = await ev(`(() => { const c = document.querySelector('#cropCanvas'); const d = c.getContext('2d').getImageData(2,2,1,1).data; return [d[0],d[1],d[2]]; })()`);
    check("舞台背景为黑色（同视频）", corner[0] === 0 && corner[1] === 0 && corner[2] === 0, corner);
    await click("#cropReset"); await sleep(250);
    await ev(`cropScale.value = '0'; cropScale.dispatchEvent(new Event('input'))`);
    check("竖图可缩至转盘宽度", near(await slider(), .8));
    await click("#cropSave"); await sleep(400);
    check("保存后保留 0.8 倍缩放", near((await savedCrop()).scale, .8));
    const pDef = await sample(30, 0.3);
    check("复位后扇区显示图片中部（不再是对准的面部）", !yellow(pDef), pDef);
    await shot("02-wheel-default");

    // ---------- B. 双指缩放：以两指中点为基准 ----------
    await load(mkState([item("i1", "火锅", PHOTO, { crop: { scale: 3, ox: -1.5, oy: -2.25 } }), item("i2", "寿司", ""), item("i3", "烧烤", "")]));
    await openGroup(); await clickSector(); await sleep(500);
    const st = await stage(), cx = st.W / 2, cy = st.H / 2;
    check("打开时载入已保存的缩放倍数", near(await slider(), 3, 0.01), await slider());
    check("缩放读数显示 3.0×", (await ev(`document.querySelector('#cropZoom').textContent`)) === "3.0×");
    await ptr("pointerdown", 1, cx - 60, cy); await ptr("pointerdown", 2, cx + 60, cy);
    await ptr("pointermove", 1, cx - 120, cy); await ptr("pointermove", 2, cx + 120, cy);
    check("双指张开过程中实时放大到 6 倍", near(await slider(), 6, 0.01), await slider());
    await ptr("pointerup", 1, cx - 120, cy); await ptr("pointerup", 2, cx + 120, cy); await sleep(100);
    // 两指中点在舞台中央（= 窗口中心），放大 2 倍后该点内容不动：图片中心相对中点的偏移也 ×2
    check("松手后保持 6 倍", (await slider()) === 6, await slider());
    await click("#cropSave"); await sleep(300);
    const c1 = await savedCrop();
    check("双指缩放以中点为基准：倍数 ×2、图片中心到中点的距离也 ×2", near(c1.scale, 6, 0.01) && near(c1.ox, -3.0, 0.03) && near(c1.oy, -4.5, 0.03), c1);
    // 偏心的双指缩放：中点不在画布中心，校验中点下方的图片像素在缩放前后不变（纵向不能有视口坐标偏差）
    await load(mkState([item("i1", "火锅", PHOTO, { crop: { scale: 3, ox: -1.5, oy: -2.25 } }), item("i2", "寿司", ""), item("i3", "烧烤", "")]));
    await openGroup(); await clickSector(); await sleep(500);
    const stB = await stage(), bx = stB.W / 2 + 50, by = stB.H / 2 + 60;
    const srcUnder = (c, x, y) => { const fit = 1 / 1200, f = fit * c.scale * stB.S, iw = 900; const icx = stB.W / 2 - c.ox * stB.S / 2, icy = stB.H / 2 - c.oy * stB.S / 2; return [(x - (icx - iw * f / 2)) / f, (y - (icy - 1200 * f / 2)) / f]; };
    const s0 = srcUnder({ scale: 3, ox: -1.5, oy: -2.25 }, bx, by);
    await ptr("pointerdown", 1, bx - 40, by); await ptr("pointerdown", 2, bx + 40, by);
    await ptr("pointermove", 1, bx - 100, by); await ptr("pointermove", 2, bx + 100, by);
    await ptr("pointerup", 1, bx - 100, by); await ptr("pointerup", 2, bx + 100, by); await sleep(100);
    await click("#cropSave"); await sleep(300);
    const cB = await savedCrop(), s1 = srcUnder(cB, bx, by);
    check("偏心双指缩放：倍数 ×2.5，且两指中点下方的图片内容不动", near(cB.scale, 7.5, 0.01) && near(s1[0], s0[0], 1) && near(s1[1], s0[1], 1), { cB, before: s0.map(Math.round), after: s1.map(Math.round) });
    check("偏心缩放后的偏移量符合预期（纵横向都正确）", near(cB.ox, -3.75 + 150 / stB.S, 0.03) && near(cB.oy, -5.625 + 180 / stB.S, 0.03), { cB, S: stB.S });

    // ---------- C. 单指拖动：图片跟手移动（从当前已保存的裁剪状态出发） ----------
    const c0 = await savedCrop();
    await clickSector(); await sleep(500);
    const st2 = await stage(), cx2 = st2.W / 2, cy2 = st2.H / 2;
    await ptr("pointerdown", 1, cx2, cy2); await ptr("pointermove", 1, cx2 + 40, cy2 - 20); await ptr("pointermove", 1, cx2 + 40, cy2 - 20); await ptr("pointerup", 1, cx2 + 40, cy2 - 20);
    await click("#cropSave"); await sleep(300);
    const c2 = await savedCrop();
    check("拖动 40px/-20px 后图片中心同向移动 40px/-20px", near(c2.scale, c0.scale, 0.01) && near(c2.ox, c0.ox - 80 / st2.S, 0.03) && near(c2.oy, c0.oy + 40 / st2.S, 0.03), { c2, expect: { ox: c0.ox - 80 / st2.S, oy: c0.oy + 40 / st2.S } });

    // ---------- D. 滑块缩放（以窗口中心为基准）与上限 ----------
    await clickSector(); await sleep(500);
    await ev(`(() => { const s = document.querySelector('#cropScale'); s.value = '2.5'; s.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await click("#cropSave"); await sleep(300);
    const c3 = await savedCrop();
    const lim = 0.75 * 2.5 - 0.6;
    check("滑块设为 2.5 倍：倍数生效、偏移按比例缩小并限制在图片内", near(c3.scale, 2.5, 0.01) && near(c3.ox, Math.max(-lim, Math.min(lim, c2.ox * 2.5 / c2.scale)), 0.03) && Math.abs(c3.ox) <= lim + 1e-6, c3);
    check("滑块上限为 8", (await ev(`document.querySelector('#cropScale').max`)) === "8");

    // ---------- E. 双击：已放大 → 复位；未放大 → 以点击处为中心放大 ----------
    await clickSector(); await sleep(500);
    const st3 = await stage();
    const tap = async (x, y) => { await ptr("pointerdown", 1, x, y); await ptr("pointerup", 1, x, y); };
    await tap(st3.W * 0.3, st3.H * 0.4); await sleep(80); await tap(st3.W * 0.3, st3.H * 0.4); await sleep(450);
    check("双击后已放大的图片复位到 1 倍", near(await slider(), 1, 0.01), await slider());
    await ptr("pointerdown", 1, st3.W / 2, st3.H / 2); await ptr("pointerup", 1, st3.W / 2, st3.H / 2);
    await sleep(120);
    await ptr("pointerdown", 1, st3.W / 2, st3.H / 2); await ptr("pointerup", 1, st3.W / 2, st3.H / 2);
    await sleep(450);
    check("再双击放大到 2.5 倍", near(await slider(), 2.5, 0.01), await slider());
    await shot("03-crop-wheel-after-double-tap");
    await click("#cropCancel");

    // ---------- F. 翻牌：点卡片进入裁剪，窗口为 3:4 卡片 ----------
    await load(mkState([item("i1", "火锅", PHOTO), item("i2", "寿司", "", { enabled: false }), item("i3", "烧烤", "", { enabled: false })]));
    await openGroup();
    await click("#view-group .mode-btn[data-mode=flip]"); await sleep(300);
    check("翻牌模式显示操作提示", !(await ev(`document.querySelector('#flipHint').classList.contains('hidden')`)) && (await ev(`getComputedStyle(document.querySelector('#flipHint')).display`)) !== "none");
    await click("#bigSpinBtn"); await sleep(350);
    check("翻牌绕 Y 轴旋转且未提前显示结果", await ev(`document.querySelector('.flip-inner').style.transform.includes('rotateY') && flipFrontText.textContent === '?'`));
    await sleep(2650);
    check("翻牌后弹出结果", !(await ev(`document.querySelector('#resultOverlay').classList.contains('hidden')`)));
    await shot("04-result-flip");
    await click("#resultClose"); await sleep(200);
    await click("#flipCard"); await sleep(500);
    check("点击翻牌卡片打开裁剪弹层", await editorOpen());
    check("标题为「调整翻牌配图」", (await ev(`document.querySelector('#cropTitle').textContent`)) === "调整翻牌配图");
    await sleep(200);
    await shot("05-crop-flip");
    await ev(`(() => { const s = document.querySelector('#cropScale'); s.value = '2'; s.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await click("#cropSave"); await sleep(400);
    const cf = await savedCrop();
    check("翻牌裁剪保存成功", near(cf.scale, 2, 0.01), cf);
    const tf = await ev(`document.querySelector('#flipFrontImg').style.cssText`);
    check("保存后翻牌卡片立即套用新的取景", /width:\s*[\d.]+px/.test(tf) && /translate\(/.test(tf), tf);
    await shot("06-flip-cropped");

    // ---------- G. 列表缩略图与选项编辑弹层也能进入裁剪 ----------
    await click("#view-group .mode-btn[data-mode=wheel]"); await sleep(300);
    await click("#itemsList .thumb[data-crop-item]"); await sleep(400);
    check("点选项列表里带配图的缩略图打开裁剪", await editorOpen());
    await click("#cropCancel"); await sleep(200);
    await click("[data-edit-item=i1]"); await sleep(200);
    await click("#imgCropBtn"); await sleep(400);
    check("选项编辑弹层里点「调整显示区域」进入裁剪", await editorOpen() && (await ev(`document.querySelector('#itemEditorOverlay').classList.contains('hidden')`)));
    await click("#cropCancel"); await sleep(200);
    await click("#itemsList [data-edit-item=i2]"); await sleep(200);
    const noBtn = await ev(`(() => { const b = document.querySelector('#imgCropBtn'); b.click(); return document.querySelector('#toast').textContent; })()`);
    check("没有配图的选项点「调整显示区域」只提示，弹层不关也不开裁剪", !(await editorOpen()) && /没有配图/.test(noBtn) && !(await ev(`document.querySelector('#itemEditorOverlay').classList.contains('hidden')`)), noBtn);
    await click("#itemCancel");

    // ---------- H. 随机数数字框 ----------
    await tab("number");
    const box = await ev(`(() => { const app = document.querySelector('#app').getBoundingClientRect(); const b = document.querySelector('.num-box').getBoundingClientRect(); const i = document.querySelector('#numMin'); const cs = getComputedStyle(i); const bs = getComputedStyle(document.querySelector('.num-box')); return { left: b.left - app.left, right: app.right - b.right, width: b.width, height: b.height, bg: cs.backgroundColor, color: cs.color, shadow: bs.boxShadow, text: getComputedStyle(document.querySelector('.num-box')).getPropertyValue('--num-bezel') }; })()`);
    check("数字框居中，左右都不贴边", box.left >= 24 && box.right >= 24 && box.width <= 150, box);
    check("输入区为浅灰底黑字", box.bg === "rgb(236, 238, 243)" && box.color === "rgb(17, 17, 17)", box);
    check("边框有立体感（外凸 + 内凹阴影）", /inset/.test(box.shadow) && box.shadow.split("inset").length >= 3, box.shadow);
    await ev(`document.querySelector('#numMin').value = '-5'; document.querySelector('#numMax').value = '5'`);
    await click("#numGenBtn"); await sleep(150);
    const num = parseInt(await ev(`document.querySelector('#numResult').textContent`), 10);
    check("随机数（含负数）正常生成", num >= -5 && num <= 5, num);
    await shot("07-number-dark");
    await tab("settings"); await click("[data-theme-opt=light]"); await sleep(300);
    await shot("08-settings-light");
    await tab("number"); await shot("09-number-light");
    await tab("home"); await shot("10-home-light");
    await openGroup(); await shot("11-wheel-light");
    await clickSector(); await sleep(500); await shot("12-crop-light"); await click("#cropCancel");
    await tab("settings"); await click("[data-theme-opt=dark]"); await sleep(300); await tab("home"); await shot("13-home-dark");
    check("关于卡片显示版本号", (await ev(`document.querySelector('#appVersion').textContent`)) === "版本 1.0.6", await ev(`document.querySelector('#appVersion').textContent`));
    check("首页分类卡片带彩色图标", (await ev(`document.querySelectorAll('.group-card .g-icon').length`)) === 1);
    check("底部标签有胶囊高亮", (await ev(`document.querySelectorAll('#tabbar .tab .ic').length`)) === 4);

    const pointer = (sel, type, y) => ev(`document.querySelector('${sel}').dispatchEvent(new PointerEvent('${type}',{bubbles:true,isPrimary:true,pointerId:1,clientY:${y}}))`);
    await click('#newGroupBtn');
    check('新建分类不显示删除入口', await ev(`deleteGroupBtn.classList.contains('hidden')`));
    await click('#groupCancel');
    await pointer('[data-open]', 'pointerdown', 20); await pointer('[data-open]', 'pointermove', 45); await sleep(650);
    check('拖动取消长按', await ev(`groupEditorOverlay.classList.contains('hidden')`));
    await pointer('[data-open]', 'pointerup', 45);
    await pointer('[data-open]', 'pointerdown', 20); await sleep(650); await pointer('[data-open]', 'pointerup', 20); await click('[data-open]');
    check('长按打开设置且不进入分类', await ev(`groupEditorTitle.textContent==='分类设置' && !groupEditorOverlay.classList.contains('hidden') && !deleteGroupBtn.classList.contains('hidden') && document.querySelector('#view-group').classList.contains('hidden')`));
    await ev(`groupName.value='午餐'`); await click('#colorDots button'); await click('#groupSave');
    await pointer('[data-open]', 'pointerdown', 20); await pointer('[data-open]', 'pointerup', 20); await openGroup();
    check('短按进入改名后的分类', await ev(`headerTitle.textContent==='午餐'`));
    const data = mkState([item('a','甲','',{weight:3}),item('b','乙','',{weight:2})]);
    data.settings.noRepeat = true;
    await load(data); await openGroup(); await click('[data-mode=ball]'); await shot('14-ball');
    check('权重按球数展示', await ev(`ballCount.textContent.startsWith('5 颗球')`));
    await pointer('#ballLever','pointerdown',20); await pointer('#ballLever','pointermove',65); await pointer('#ballLever','pointerup',65);
    await click('[data-mode=flip]'); await click('#bigSpinBtn'); await sleep(2700);
    check('拉杆只抽一次且锁定模式', await ev(`!resultOverlay.classList.contains('hidden') && JSON.parse(localStorage.chouchoule_v1).history.length===1 && JSON.parse(localStorage.chouchoule_v1).settings.mode==='ball'`));
    await click('#resultAgain'); await sleep(2700);
    check('再抽不重复且空池禁用拉杆', await ev(`new Set(JSON.parse(localStorage.chouchoule_v1).history.map(i=>i.itemId)).size===2 && ballLever.disabled && bigSpinBtn.disabled`));
    await click('#resultClose'); await click('#resetPicksBtn');
    check('重置恢复全部小球', await ev(`!ballLever.disabled && ballCount.textContent.startsWith('5 颗球')`));
    // ---------- I. 导入备份时限制裁剪参数 ----------
    const evil = JSON.stringify({ groups: [{ name: "x", color: "#ff8a5c", items: [{ text: "a", image: PHOTO, crop: { scale: 99, ox: 5, oy: -99 } }] }], settings: {} });
    await ev(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(evil)}], "b.json", { type: "application/json" })); const fi = document.querySelector('#importFileInput'); fi.files = dt.files; fi.dispatchEvent(new Event('change')); return 1; })()`);
    await sleep(1200);
    const ic = JSON.parse(await ev(`localStorage.getItem('chouchoule_v1')`)).groups[0].items[0].crop;
    check("导入备份时限制缩放上限和偏移", ic.scale === 8 && ic.ox === 5 && ic.oy === -8, ic);

    // 分类整理、配图引用与历史分布。独立构造种子，不依赖前一节的状态。
    {
      const seed = mkState([item('food','火锅',PHOTO,{picked:true,weight:4}),item('other','面条','')]);
      seed.groups.push({ id:'g2', name:'晚餐', color:'#4fd1c5', items:[item('dinner','火锅','')] });
      seed.history = ['food','food','other','dinner'].map((id,i)=>({id:'h'+i,itemId:id,text:i===2?'面条':'火锅',groupName:i===3?'晚餐':'测试',ts:Date.now()-i*1000}));
      await load(seed);
      const groups = () => ev(`JSON.parse(localStorage.chouchoule_v1).groups`);
      await click('#manageGroupsBtn'); await sleep(400);
      await click('#manageList [data-duplicate]'); await sleep(150);
      const [original,copy] = await groups();
      check('复制分类生成新 ID 并重置抽取状态',original.id!==copy.id && original.items[0].id!==copy.items[0].id && !copy.items[0].picked && copy.items[0].weight===4);
      check('副本复用已保存配图',original.items[0].image.startsWith('idb:') && copy.items[0].image===original.items[0].image);
      await shot('manage-groups');
      await ev(`(() => {const grip=document.querySelector('#manageList .sort-grip'), box=grip.getBoundingClientRect(), step=grip.closest('.manage-row').nextElementSibling.getBoundingClientRect().top-grip.closest('.manage-row').getBoundingClientRect().top; for(const t of ['pointerdown','pointermove','pointerup']) grip.dispatchEvent(new PointerEvent(t,{pointerId:1,isPrimary:true,bubbles:true,clientY:box.top+22+(t==='pointerdown'?0:step)}));})()`);
      check('拖动分类改变顺序并持久化',(await groups())[0].id===copy.id);
      await click('#manageDone'); await openGroup(); await click('#itemsList [data-edit-item]'); await click('#imgClearBtn'); await click('#itemSave'); await sleep(250);
      await ev('location.reload()'); await sleep(1200);
      await click('.group-card[data-open=g]'); await sleep(350);
      check('更换副本图片不影响原分类的配图',await ev(`document.querySelector('[data-crop-item=food]').style.backgroundImage.includes('data:image')`));
      await tab('home'); await click('#manageGroupsBtn'); await sleep(350);
      await ev(`window.savedManageConfirm=window.confirm;window.manageCalls=0;window.confirm=()=>{window.manageCalls++;return false}`);
      await click('#manageAll'); await click('#manageDelete');
      check('批量删除至少保留一个分类',(await groups()).length===3 && await ev('window.manageCalls===0'));
      await click('#manageList .manage-row:nth-child(2) input'); await click('#manageDelete');
      check('取消批量删除不改数据',(await groups()).length===3 && await ev('window.manageCalls===1'));
      await ev('window.confirm=()=>true'); await click('#manageDelete'); await click('#manageDone');
      check('确认批量删除仅保留未勾选分类',(await groups()).length===1 && (await groups())[0].id==='g');
      await tab('history');
      check('历史分布按分类区分同名结果，已删分类数据保留',await ev(`document.querySelectorAll('#statsBars .stats-line').length===3 && statsBars.textContent.includes('50.0%') && document.querySelectorAll('.history-item').length===4`));
      await ev(`historyFilter.selectedIndex=1;historyFilter.dispatchEvent(new Event('change'))`);
      check('筛选分类后统计次数与实际频率同步变化',await ev(`statsSummary.textContent.includes('3 次抽取') && statsBars.textContent.includes('66.7%') && document.querySelectorAll('.history-item').length===3`));
      await shot('history-stats');
      await click('#clearHistoryBtn'); await ev('window.confirm=window.savedManageConfirm');
      check('清空历史后无残留统计',await ev(`historyStats.classList.contains('hidden') && !historyEmpty.classList.contains('hidden') && !statsBars.textContent`));
    }

    check("全程无脚本报错", errors.length === 0, errors.join(" | "));
    console.log(`\n${pass} passed, ${fail} failed`); console.log("screenshots:", OUT);
  } catch (e) { console.error("ERROR", e); fail++; }
  finally {
    server.close();
    if (closeBrowser && edge.exitCode === null) {
      closeBrowser().catch(() => {});
      await Promise.race([exited, sleep(3000)]);
    }
    if (edge.exitCode === null) edge.kill();
    if (path.dirname(profile) === path.resolve(require('os').tmpdir()) && /^yuan-edge-[a-z0-9]{6}$/i.test(path.basename(profile))) {
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); }
      catch (err) { console.warn('临时配置仍被占用，请稍后清理：', profile, err.code); }
    }
  }
  process.exit(fail ? 1 : 0);
})();
