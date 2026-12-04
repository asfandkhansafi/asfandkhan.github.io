const { execFileSync } = require("node:child_process");

function gitToken() {
  const input = "protocol=https\nhost=github.com\n\n";
  const out = execFileSync("git", ["credential", "fill"], { input, encoding: "utf8" });
  const line = out.split(/\r?\n/).find((l) => l.startsWith("password="));
  return line ? line.slice("password=".length) : null;
}

(async () => {
  const token = process.env.GITHUB_TOKEN || gitToken();
  if (!token) throw new Error("No token found");
  const res = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "fork-deploy-check",
    },
  });
  const body = await res.json();
  console.log(JSON.stringify({ status: res.status, login: body.login, name: body.name, type: body.type, message: body.message }, null, 2));
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
