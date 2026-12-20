// 用 GitHub API 提交文件（必要时打标签），绕开本机 git push 被代理挡成 502 的问题。
// 用法（在仓库根目录执行）：
//   GH_TOKEN=xxx FILES="index.html,CHANGELOG.md" MSG="1.0.5：xxx" node tools/publish.js
//   GH_TOKEN=xxx FILES="..." TAG=v1.0.5 MSG="1.0.5：xxx" node tools/publish.js
// 未设 GH_TOKEN 时从 git credential fill 读取。脚本不会把 token 打印出来。
// 注意：提交前确认工作区文件就是远端需要的版本（本机 HEAD 可能落后，见 AGENT_HANDOFF.md）。
const fs = require("fs");
const path = require("path");
const cp = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const OWNER = "Cyt1315625487", REPO = "Yuan";
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const UPLOADS = `https://uploads.github.com/repos/${OWNER}/${REPO}`;

function getToken() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  const out = cp.execFileSync("git", ["credential", "fill"], {
    input: "protocol=https\nhost=github.com\n\n", encoding: "utf8", stdio: ["pipe", "pipe", "ignore"],
  });
  const m = out.match(/^password=(.+)$/m);
  if (!m) throw new Error("读取 GitHub 凭据失败，请设置 GH_TOKEN");
  return m[1].trim();
}
const TOK = getToken();
const H = { Authorization: `Bearer ${TOK}`, Accept: "application/vnd.github+json", "User-Agent": "yuan-publish", "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function req(method, url, body, extra, tries = 6) {
  let last;
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(url, { method, headers: { ...H, ...(extra || {}) }, body });
      const txt = await r.text();
      const json = txt ? JSON.parse(txt) : null;
      if (r.status === 429 || r.status >= 500) throw new Error(`${r.status} ${txt.slice(0, 160)}`);
      return { ok: r.ok, status: r.status, json };
    } catch (e) {
      last = e;
      if (i === tries) throw last;
      await sleep(1500 * i);
    }
  }
  throw last;
}

function notesFor(tag) {
  const v = tag.replace(/^v/, "");
  const text = fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8");
  const esc = v.replace(/\./g, "\\.");
  const m = text.match(new RegExp(`##\\s+${esc}\\s*[^\\n]*\\n([\\s\\S]*?)(?=\\n##\\s|$)`));
  return m ? m[1].trim() : "";
}

async function upload(rel, file) {
  const buf = fs.readFileSync(path.join(ROOT, file));
  const r = await fetch(`${UPLOADS}/releases/${rel.id}/assets?name=${encodeURIComponent(path.basename(file))}`, {
    method: "POST", headers: { Authorization: `Bearer ${TOK}`, "User-Agent": "yuan-publish", "Content-Type": "application/vnd.android.package-archive" }, body: buf,
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`上传 ${file} 失败: ${r.status} ${txt.slice(0, 160)}`);
  console.log("已上传", path.basename(file));
}

(async () => {
  const files = (process.env.FILES || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!files.length) throw new Error("请设置 FILES，例如 FILES=index.html,CHANGELOG.md");
  const msg = process.env.MSG || "更新";
  const tag = process.env.TAG || "";

  const base = await req("GET", `${API}/commits/main`);
  if (!base.ok) throw new Error("读取 main 失败: " + base.status);
  const tree = [];
  for (const f of files) {
    const content = fs.readFileSync(path.join(ROOT, f)).toString("base64");
    const b = await req("POST", `${API}/git/blobs`, JSON.stringify({ content, encoding: "base64" }));
    if (!b.ok) throw new Error(`blob ${f}: ${b.status}`);
    tree.push({ path: f, mode: "100644", type: "blob", sha: b.json.sha });
  }
  const nt = await req("POST", `${API}/git/trees`, JSON.stringify({ base_tree: base.json.commit.tree.sha, tree }));
  if (!nt.ok) throw new Error("创建 tree: " + nt.status);
  const cm = await req("POST", `${API}/git/commits`, JSON.stringify({ message: msg, tree: nt.json.sha, parents: [base.json.sha] }));
  if (!cm.ok) throw new Error("创建 commit: " + cm.status);
  const up = await req("PATCH", `${API}/git/refs/heads/main`, JSON.stringify({ sha: cm.json.sha, force: false }));
  if (!up.ok) throw new Error("更新 main: " + up.status);
  console.log("已提交", files.join(", "), "→", cm.json.sha.slice(0, 7));

  if (!tag) return;
  const tg = await req("POST", `${API}/git/refs`, JSON.stringify({ ref: `refs/tags/${tag}`, sha: cm.json.sha }));
  if (!tg.ok && !/already exists/i.test(tg.json?.message || "")) throw new Error("打标签: " + tg.status);
  console.log("标签", tag, "→", cm.json.sha.slice(0, 7));

  // 轮询自动 Release：404 表示尚未生成，不能当成错误
  let rel = null;
  for (let i = 0; i < 60; i++) {
    await sleep(5000);
    const r = await req("GET", `${API}/releases/tags/${tag}`, undefined, undefined, 3);
    if (r.ok) { rel = r.json; break; }
    if (r.status !== 404) throw new Error("查询 Release: " + r.status);
    if (i % 6 === 5) console.log("等待自动 Release…");
  }
  if (!rel) {
    console.log("自动 Release 超时，改用 API 手动创建");
    const body = `## 安装\n\n1. 下载下方 \`Yuan.apk\` 安装即可\n2. 支持安卓 7.0 及以上\n\n## 更新内容\n\n${notesFor(tag)}\n`;
    const cr = await req("POST", `${API}/releases`, JSON.stringify({ tag_name: tag, name: `缘，妙不可言 v${tag.replace(/^v/, "")}`, body }));
    if (!cr.ok) throw new Error("手动创建 Release: " + cr.status);
    rel = cr.json;
  }
  const want = "dist/Yuan.apk";
  if (fs.existsSync(path.join(ROOT, want)) && !(rel.assets || []).some((a) => a.name === path.basename(want))) await upload(rel, want);
  console.log("RELEASE=" + rel.html_url);
  console.log("ASSETS=" + (rel.assets || []).map((a) => a.name).join(","));
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
