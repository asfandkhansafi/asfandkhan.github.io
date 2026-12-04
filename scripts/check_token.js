const { execFileSync } = require("node:child_process");
const input = "protocol=https\nhost=github.com\n\n";
const out = execFileSync("git", ["credential", "fill"], { input, encoding: "utf8" });
const token = out.split(/\r?\n/).find((l) => l.startsWith("password=")).slice("password=".length);

(async () => {
  for (const path of ["/user/repos?per_page=5", "/user/installations", "/repos/asfandkhansafi/asfandkhan.github.io"]) {
    const res = await fetch("https://api.github.com" + path, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "token-check" },
    });
    const text = await res.text();
    let body; try { body = JSON.parse(text); } catch { body = text; }
    const summary = Array.isArray(body) ? body.map((r) => r.full_name || r.id) : body.message || body.total_count || Object.keys(body).slice(0, 5);
    console.log(`${path}: ${res.status} ${JSON.stringify(summary)}`);
  }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
