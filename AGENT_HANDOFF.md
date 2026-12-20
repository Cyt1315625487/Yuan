# AGENT_HANDOFF — 缘，妙不可言 / Yuan 项目交接

> 给接手继续更新的 agent 看。这里记录**设计过程、决策原因、踩过的坑和完整更新流程**，不只是最终代码说明。
> 最后更新：2026-12-20，对应版本 **1.0.4 / versionCode 6**，Release：https://github.com/Cyt1315625487/Yuan/releases/tag/v1.0.4
> 远端 main 已包含本交接文档（发布提交之后的补充提交，SHA 请以 API 查询为准）。

---

## 0. 接手前必读（5 条）

1. **页面源码只有一份**：仓库根目录 `index.html`（单文件，内联 CSS/JS）。改功能只改它，构建时复制进 APK；不要改 `android/app/src/main/assets/` 里的副本（没有这个副本）。
2. **本机 git 状态不可信**：本地 HEAD 曾是旧的 `c1d1858`（1.0.2），远端 main 已包含 1.0.4 发布及本交接文档；工作区文件本身与远端一致，但索引/HEAD 落后。网络恢复后执行 `git fetch origin && git reset --mixed origin/main` 对齐（不会动工作区文件）。**不要基于当前本地 HEAD 直接 commit/push**，否则会回退远端。日常发布用 `tools/publish.js`（走 GitHub API，绕开 git push 502）。
3. **每次更新必须升版本号**：`android/app/build.gradle` 的 `versionCode +1`、`versionName +0.0.1`，并在 `CHANGELOG.md` 增加 `## X.Y.Z （日期）` 段落；Release 正文由 workflow 自动从该段落提取。
4. **APK 固定叫 `dist/Yuan.apk`**，不放版本号；应用名固定「缘，妙不可言」，仓库名 `Yuan`（GitHub 不支持中文仓库名）。
5. **鸿蒙适配已被用户明确取消**：不要创建 `harmony/` 工程。HarmonyOS ≤4 可直接装 APK；NEXT/5/6 不支持 APK，需华为签名 + 应用市场上架或注册 UDID 的调试侧载（详见第 11 节）。

---

## 1. 项目是什么 / 当前状态

- 产品形态：安卓 App（单个 APK），系统 WebView 加载本地 `index.html`，**零权限、纯本地、卸载即清空**。
- 功能：分类 / 加权抽取 / 转盘与翻牌动画 / 选项配图裁剪 / 不重复抽取 / 历史 / 皮肤自定义 / 备份导入导出 / 独立随机数页。
- 当前发布：v1.0.4，APK `dist/Yuan.apk`（75,287 字节，v2 签名，`aapt dump permissions` 只有 package 行）。
- 用户偏好：中文沟通、指令简洁、直接给结果、不要反复追问。

## 2. 文件地图

| 路径 | 作用 |
|---|---|
| `index.html` | **唯一页面源码**，单文件 PWA 式结构（已移除 Service Worker / manifest / 安装横幅） |
| `android/` | 原生壳：一个 `MainActivity.java` + WebView 配置 + 图标 + 主题 |
| `android/app/build.gradle` | 版本号；`copyWebApp` 任务把 `../../index.html` 复制进 assets |
| `android/keystore/` | 正式签名密钥（**只在本地，已 gitignore；丢失则无法覆盖安装**） |
| `dist/Yuan.apk` | 发布产物，Release 固定附它 |
| `CHANGELOG.md` | 各版本更新内容，Release 正文自动提取当前版本段落 |
| `.github/workflows/release.yml` | 推送 `v*` 标签时自动建 Release、附 APK、写入更新内容 |
| `README.md` | 用户说明（安装、特点、构建） |
| `tests/logic.test.js` | Node 逻辑测试 38 项（备份校验、转义、存储失败、裁剪取景数学） |
| `tests/browser.test.js` | 无头 Edge 端到端 37 项（手势、翻牌、数字框、截图） |
| `tests/photo900x1200.jpg` | 测试配图（6 色格子 + 黄色「脸」标记，便于验证缩放是否对准） |
| `tests/shots/` | 浏览器测试生成的截图（gitignore） |
| `tools/publish.js` | GitHub API 提交文件 + 打标签 + 确认 Release，绕开 git push 故障 |
| `AGENT_HANDOFF.md` | 本文件 |

---

## 3. 设计演进（为什么变成现在这样）

| 版本 | 做了什么 | 决策原因 / 经验 |
|---|---|---|
| 1.0.0 | 网页 → APK，删掉所有「安装到桌面」内容（横幅、指引、Service Worker、manifest、PWA 图标） | 用户要「发给别人直接装、无联网权限、卸载即清空」 |
| 1.0.1 | 配图迁 IndexedDB、历史只存选项 id、导入备份逐字段校验、转盘每帧不再重设 canvas | localStorage 写满会静默失败；200 条旧格式历史超限，新格式仅 18KB |
| 1.0.1 | 点击扇区进入裁剪（拖动 + 滑块） | 用户希望配图能局部取景 |
| 1.0.2 | 配图铺满整个扇形 / 整张卡片、固定扇形窗口、随机数页、改名「缘，妙不可言」、APK 改名 Yuan.apk | 用户要求「整体与视频保持一致」 |
| 1.0.3 | 双指缩放、拖动、标签顺序改为 分类｜随机数｜历史｜设置、Release 自动写更新内容 | 用户要求新功能一律放历史左边 |
| 1.0.4 | **重写取景模型**（旧放大逻辑失效）、黑色全宽裁剪舞台、真正以两指中点为基准缩放、翻牌裁剪入口、1080px 配图、数字框与 UI 美化 | 见第 5、6 节；用户给了参考视频，要求「做成视频的效果」 |

---

## 4. 页面架构与数据模型

### 4.1 路由与布局
- `views = ["home","group","history","number","settings"]`；底部标签固定顺序：**分类｜随机数｜历史｜设置**（设置最右，历史紧邻其左，新功能插在历史左边）。
- `#app` 最大宽度 520px；手机满宽，桌面显示成手机框；`main` 可滚动，`nav#tabbar` 固定底部，安全区用 `env(safe-area-inset-*)`。
- 顶部 `body::before` 是主题色径向光晕；`header` 半透明 + `backdrop-filter`。

### 4.2 状态结构（`state`）
```js
{
  groups: [{ id, name, color, items: [
    { id, text, image, weight, enabled, picked, crop: { scale, ox, oy } }
  ]}],
  history: [{ id, groupName, itemId, text, ts }],  // 不复制 image，按 itemId 回查
  settings: { theme, palette, accent, bgColor, bgPattern, mode, sound, haptics, noRepeat, slowStop }
}
```
- `localStorage` key：`chouchoule_v1`；`IndexedDB` 库：`chouchoule-images`，store：`images`。
- `image` 取值：`""`｜`"idb:<key>"`｜`dataURL`｜`http(s)` 链接（导入允许，但 App 无网络权限所以实际只显示本地图）。
- 启动流程：`applySkin()` → `bind()` → 显示版本 → `show("home")` → `migrateImages()`（把旧版内联 dataURL 搬到 IndexedDB，再 `pruneImages()` 清理无引用图）。
- 导入校验 `sanitizeState()`：id 全部重新生成（历史 itemId 映射），文本/颜色/权重/枚举收敛，svg dataURL 丢弃，模板用 `esc()` / `cssUrl()` 转义防 XSS。限制：groups 200、items 1000、history 500、text 50、name 40、单图 4MB、备份文件 60MB。

### 4.3 抽取引擎
- `availableItems()` 过滤停用与（可选）已抽过的项；`weightedPick()` 按权重随机；`noRepeat` 抽中后标记 `picked`，分类页可重置。
- 转盘 `spinWheel()`：按目标扇区中心计算停角，easeOutQuart 缓停，可开关缓停/音效/震动；翻牌 `flipDraw()`：洗牌抖动 1.5s → 翻面 → 550ms 后写入历史并弹结果。
- 历史记录在 `finishDraw()` 写入，只存 `itemId`；结果弹层图片由 `paintResult()` 用 canvas 按裁剪区域绘制。

---

## 5. 配图裁剪系统（最核心，改动时务必读完）

### 5.1 旧模型的缺陷（已废弃，别再踩）
旧代码：`srcSize = min(base × scale, 长边)`，把 `srcSize` 的方形区域画进转盘外接正方形。
- `scale` 越大取景越广（相当于**缩小**图片），与「放大」语义相反；
- 正方形图片 `min(3×base, base) = base`，滑块完全不起作用；
- 1.0.3 的双指缩放实际几乎无效——这就是用户发视频要求重做的原因。

### 5.2 新模型（1.0.4）
常量（`index.html` 顶部）：
```js
CROP_MAX = 8
DEFAULT_CROP = { scale: 1, ox: 0, oy: 0 }
WHEEL_WIN = { w: 0.6, h: 0.6 }   // 转盘：外接正方形，边长 = 舞台边长的 60%
FLIP_WIN  = { w: 0.54, h: 0.72 } // 翻牌：卡片 3:4
```
**约定**：把裁剪舞台边长记为 1，中心在 0.5；窗口固定在舞台中央。
- `cropFit(iw, ih, win) = max( min(1/iw, 1/ih), max(win.w/iw, win.h/ih) )`
  —— scale=1 时尽量整张放进舞台，同时保证能盖满窗口（极窄长图也能盖住）。
- `cropBounds(iw, ih, s, win) = { ox: iw·f − win.w, oy: ih·f − win.h }`，其中 `f = cropFit·s`；偏移上限保证窗口始终落在图片内。
- `cropSourceRect(iw, ih, crop, win)` 返回图片上的取景矩形 `{sx, sy, sw, sh}` 及 `f, icx, icy`：
  - `f = cropFit·scale`（舞台单位/图片像素）
  - 图片中心 `icx = 0.5 − ox/2`，`icy = 0.5 − oy/2`
  - `sx = (0.5 − win.w/2 − icx)/f + iw/2`，`sy` 同理；`sw = win.w/f`，`sh = win.h/f`
- **`ox/oy` 的含义**：图片中心相对舞台中心的偏移，以舞台半边长为单位；与放大倍数无关（图片中心在舞台上的位置固定）。换算成图片像素时要除以 `scale`。
- `sanitizeCrop()` 把 scale 收敛到 1–8、ox/oy 到 ±8；`cropSourceRect()` 再按 `cropBounds()` 二次收敛，所以任何越界输入都不会露出空白。

### 5.3 舞台绘制（`renderCropCanvas`）
1. 黑色舞台铺满弹层宽度（`.crop-stage{height:min(100vw,58dvh)}`，S = min(W,H)）；
2. 整张图片按 `f = cropFit·scale·S` 绘制，中心在 `(W/2 − ox·S/2, H/2 − oy·S/2)`；
3. 窗口外压暗 45%（转盘圆内窗口外再压暗 30%），窗口内保持清晰；
4. 固定轮廓：转盘是白色细圆 + 内部枢纽虚圆 + 该选项扇形的主题色描边；翻牌是 3:4 圆角白框。
   **窗口轮廓固定不动，动的是图片**——这是参考视频的核心视觉。

### 5.4 手势数学（`setCropPlacement` + 绑定处）
- 单指：`icx' = icx + Δx`，`icy' = icy + Δy`，图片跟手移动。
- 双指：起始记录 `s0, icx0, icy0, m0(两指中点), d0(间距)`；移动时 `s = clamp(s0·d/d0, 1, 8)`，`k = s/s0`，
  `icx' = mx − k·(m0x − icx0)`，`icy' = my − k·(m0y − icy0)` → **中点下的图片内容保持不动**。
- **踩坑（1.0.4 实测）**：`clientX/clientY` 是视口坐标，`icx/icy` 是画布内坐标。必须先把指针坐标减去 `canvas.getBoundingClientRect()` 的 left/top；否则横向因为画布贴左边距为 0 碰巧正确，纵向会偏移一个画布顶部距离，表现为双指缩放时图片上下跳。浏览器测试专门覆盖了「偏心双指缩放」。
- 手指数量变化（1↔2）时 `rebase()` 以当前状态重新起算，避免跳变。
- 滑块：以窗口中心为基准缩放，`icx' = W/2 − k·(W/2 − icx)`（窗口里的内容原地放大）。
- 双击：已放大 → 180ms 动画复位到 1；未放大 → 以点击处为中心放大到 2.5。
- 每次状态变化都 `syncCropControls()` 同步滑块和 `N.N×` 读数，并用 `requestAnimationFrame` 节流重绘。

### 5.5 三个渲染出口必须共用同一套 crop
| 出口 | 实现 |
|---|---|
| 转盘扇区 | `drawWheel()` 用本地角度扇形 clip；`drawSectorPhoto()` 按 `WHEEL_WIN` 取景画进外接正方形 |
| 翻牌卡片 | `applyFlipImg()` 按 `FLIP_WIN` 取景，设置 `<img>` 的 width/height/translate（不用 scale，避免与模型不一致） |
| 结果弹层 | `paintResult()` 用 canvas 按 `WHEEL_WIN` 绘制；图片懒加载完成后 `wheelImg()` 会回调重画 |

### 5.6 裁剪入口与配图分辨率
- 入口：点转盘扇区；点翻出的翻牌卡片（`lastFlipItem`）；点选项列表带 ✎ 标记的缩略图（`data-crop-item`）；选项编辑弹层「调整显示区域」（未保存的新图会提示先保存）。翻牌模式打开时窗口自动变成 3:4，标题也变成「调整翻牌配图」。
- 选图压缩：`handleImageFile()` 最长边 1080px、JPEG 0.86（旧版 480px，放大后糊成马赛克）。
- 转盘旋转每帧重画，所以 `wheelImg()` 把 >640px 的图先画到缩放画布再缓存；原图仍用于裁剪编辑器。

### 5.7 兼容性提醒
1.0.4 之前保存的 `crop.scale > 1` 表示「取景变广」，现在表示「放大」，老配图观感可能变化，需用户微调后重新保存；scale=1 的旧数据语义不变。

---

## 6. UI 设计语言

- 深色为默认主题，浅色通过 `[data-theme="light"]` 覆盖变量；主题色来自设置里的 8 个色点，`--accent-2` 由 `lighten()` 计算。
- 常用变量：`--bg / --surface / --surface-2 / --text / --muted / --border / --accent / --accent-2 / --danger / --success / --radius / --shadow / --shadow-sm / --num-*`。
- 卡片：20px 圆角、按分类色做渐变、左侧彩色图标、顶部双色条、轻阴影；按钮：主题色渐变 + 主按钮扫光动画。
- 标签栏：每个图标套 `.ic` 胶囊，选中态用主题色 16% 背景。
- 随机数页：`.num-panel` 卡片内放两个 **132×66px 数字框**，居中、中间「至」；外圈 `--num-bezel` 凸起高光+暗影，内部 `#eceef3` 浅灰底 + 黑字 + inset 阴影，深浅主题都高对比；输入框隐藏 number 微调箭头。
- 主题色点 32px + gap 9px，保证 8 个在 400px 宽屏上排成一行。
- 使用了 `color-mix()` / `aspect-ratio` / `:has` 之外的现代 CSS；安卓 WebView 需保持更新（minSdk 24 但 WebView 通过应用商店更新）。

---

## 7. Android 壳（`android/`）

- `MainActivity.java`：系统 WebView 加载 `file:///android_asset/index.html`；`setJavaScriptEnabled(true)`、`setDomStorageEnabled(true)`（localStorage + IndexedDB）、`setAllowFileAccess(false)`、`setBlockNetworkLoads(true)`；`shouldOverrideUrlLoading` 返回 true 禁止跳转；非 assets 请求返回空内容。
- JS 桥 `window.CclAndroid`：`saveFile(name, mime, base64)`（系统保存对话框，成功后回调 `window.__cclSaved(true/false)`）、`copy(text)`、`setTheme(dark)`；`window.__cclBack()` 让页面先关弹层/返回上一级，没人处理才退出。
- 选图/导入备份：WebChromeClient `onShowFileChooser`，按 accept 类型选 `image/*` 或任意文件；系统选择器不需要存储权限。
- `AndroidManifest.xml`：不声明任何权限、`allowBackup=false`、`dataExtractionRules` 全排除；卸载后数据全清。
- `build.gradle` 的 `copyWebApp` 从 **app 模块的 `../../index.html`** 复制（曾两次写错层级导致 APK 里没有页面）；签名密钥在 `android/keystore/`，缺失时退回调试签名。

---

## 8. 构建 / 验证 / 测试

```bash
cd D:/Downloads/DwnlData/GitHub/chouchoule
# 1) 改 index.html、版本号、CHANGELOG
export ANDROID_HOME="$LOCALAPPDATA/Android/Sdk"
cd android && ./gradlew.bat assembleRelease --offline -q && cd ..
cp android/app/build/outputs/apk/release/app-release.apk dist/Yuan.apk
# 2) 核验
"$ANDROID_HOME/build-tools/34.0.0/aapt.exe" dump permissions dist/Yuan.apk   # 只有 package 行
"$ANDROID_HOME/build-tools/34.0.0/apksigner.bat" verify --verbose dist/Yuan.apk
python - <<'EOF'
import zipfile, pathlib
print(zipfile.ZipFile('dist/Yuan.apk').read('assets/index.html') == pathlib.Path('index.html').read_bytes())
EOF
# 3) 测试（需 Node 22；浏览器测试需本机安装 Microsoft Edge）
node tests/logic.test.js index.html
node tests/browser.test.js        # 截图输出到 tests/shots/
```
- 逻辑测试用极简假 DOM + `vm` 运行 `index.html` 里的脚本，注入导出内部函数；改内部函数命名时同步更新导出注入字符串。
- 浏览器测试用无头 Edge + CDP，合成 PointerEvent 验证手势（含偏心双指缩放的中点不变量），并检查数字框计算样式与颜色。
- 测试配图是 900×1200 六色格子；黄色圆形“脸”在左上角，用来验证放大目标是否对准。重新生成方法：`pip install opencv-python-headless`，用 cv2 画格子 + 黄色圆/眼睛/嘴，JPEG 质量 88。
- **未在真机或模拟器验证**（本机内存不足跑不动模拟器）；手势只做了 CDP 合成事件验证，真机上务必手测一次。
- 浏览器测试会在 `tests/profile104/` 生成约 200MB 的 Edge 临时配置（已 gitignore），跑完可直接删除；截图在 `tests/shots/`（已 gitignore）。

---

## 9. GitHub 发布流程与踩坑

### 9.1 自动流程（workflow）
- `.github/workflows/release.yml`：推送 `v*` 标签触发；从 `android/app/build.gradle` 用 `awk -F'"' '/versionName/{print $2; exit}'` 读版本；从 `CHANGELOG.md` 提取 `## X.Y.Z` 到下一个 `##` 之间的内容写进「## 更新内容」；标题 `缘，妙不可言 vX.Y.Z`；资产固定 `dist/Yuan.apk`。
- 发版顺序：改页面/版本 → 构建 → 复制 APK 到 dist → 测试 → 提交 → 打标签 → 等 Actions 完成 → 核对 Release。

### 9.2 本机 git push 故障与 API 绕过
- `git push` 常被沙箱代理挡成 502 / Empty reply；用 `tools/publish.js` 走 GitHub API：
  ```bash
  GH_TOKEN=xxx FILES="index.html,CHANGELOG.md,android/app/build.gradle,dist/Yuan.apk" \
    MSG="1.0.5：xxx" TAG=v1.0.5 node tools/publish.js
  ```
  不设 `GH_TOKEN` 时脚本从 `git credential fill` 读取；脚本先提交文件，再打标签，再轮询 Release。
- 轮询 Release 时 **`GET /releases/tags/<tag>` 返回 404 表示还没生成，必须当作“等待”而不是错误**（1.0.4 的旧脚本在这里误判退出，已在新脚本修复）。
- WebFetch 走云端缓存，按 tag 查询可能拿到旧数据；核对时用 `/releases?per_page=5` 列表或带时间戳参数。
- 仓库默认分支 `main`，仓库地址 `https://github.com/Cyt1315625487/Yuan`。
- v1.0.2 Release（id 489239707）残留旧资产 `chouchoule-1.0.2.apk`（id 906702096），API DELETE 一直 404，只能在网页手动删；内容与 Yuan.apk 相同，不影响使用。

---

## 10. 后续更新 SOP（照做即可）

1. 明确需求，只改 `index.html`；新增按钮/样式时沿用第 6 节的语言。
2. 如果涉及裁剪：牢记第 5 节的坐标约定，**先改纯函数再改渲染/手势**，并跑 `tests/logic.test.js` 的数学用例。
3. `android/app/build.gradle`：`versionCode +1`、`versionName +0.0.1`。
4. `CHANGELOG.md` 顶部加 `## X.Y.Z （YYYY-MM-DD）` 条目（Release 正文靠它）。
5. 构建 APK、复制到 `dist/Yuan.apk`、做权限/签名/内嵌页面核验。
6. 跑两套测试；有新交互就给 `tests/browser.test.js` 补用例（它已经是 37 项的基线）。
7. 用 `tools/publish.js` 一次性提交改动并打标签（或网络好时正常 git push）。
8. 查 Actions 的「发布 Release」run 是否 success，核对 Release 资产与正文；最后在对话里给用户 Release 链接和简短变更说明。
9. 若用户要求新功能放导航：位置固定在「历史」左边。

---

## 11. 已知问题 / 待办

- 真机验证缺失：双指缩放、相册选图、备份导出、返回键在真机上的表现需用户实测。
- 老配图的 `scale > 1` 语义变化（见 5.7），只有用户自己可能遇到。
- 签名密钥只在 `android/keystore/`，提醒用户备份；丢失后新版本无法覆盖安装。
- v1.0.2 的旧资产需在网页手动删除。
- 鸿蒙：按用户要求取消。事实依据：HarmonyOS NEXT/5/6 移除 AOSP 兼容、不支持 APK；侧载需调试证书 + Profile 绑定设备 UDID + 开发者模式/HDC，普通用户做不到；正式分发需华为开发者实名账号 + 应用市场审核。HarmonyOS ≤4 可直接装现有 APK。

## 12. 经验教训清单（原因 → 处理）

| 现象 | 根因 | 处理 |
|---|---|---|
| 放大滑块/双指几乎无效 | `srcSize = min(base×scale, 长边)` 语义反了 | 重写 `cropSourceRect()`，scale 1–8 真正放大 |
| 双指缩放图片上下跳 | 视口坐标与画布坐标混用 | 指针坐标统一减画布 rect 的 left/top |
| 配图放大后糊 | 选图压到 480px | 提到 1080px；转盘另用 640px 缓存保帧率 |
| 翻牌配图无法调整 | 裁剪入口只绑在转盘扇区 | 增加卡片/缩略图/选项弹层三个入口 + 3:4 窗口 |
| localStorage 写满静默失败 | 历史复制图片、配图内联 | 配图进 IndexedDB，历史只存 itemId，写失败弹提示 |
| 恶意备份可注入 | id/文本直接进模板 | `esc()`/`cssUrl()` + 全字段校验 + id 重建 |
| 转盘旋转掉帧 | 每帧重设 canvas 尺寸 | 尺寸变化时才重设 |
| APK 里没有页面 | Gradle copyWebApp 路径写错 | 从 app 模块用 `../../index.html` |
| git push 502 | 沙箱代理 | GitHub Contents/Git Data API + `tools/publish.js` |
| 误判 Release 未创建 | 轮询把 404 当错误 | 404 = pending，继续等；超时再手动创建 |
