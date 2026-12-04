const { execFileSync } = require("node:child_process");

function gitCredentialToken() {
  const input = "protocol=https\nhost=github.com\n\n";
  const out = execFileSync("git", ["credential", "fill"], { input, encoding: "utf8" });
  const line = out.split(/\r?\n/).find((l) => l.startsWith("password="));
  return line ? line.slice("password=".length) : null;
}

const TOKEN = process.env.GITHUB_TOKEN || gitCredentialToken();
if (!TOKEN) throw new Error("GITHUB_TOKEN is required");
console.log(`Token source: ${process.env.GITHUB_TOKEN ? "provided secret" : "git credential manager"}`);

const OWNER = "asfandkhansafi";
const REPO = "asfandkhan.github.io";
const API = "https://api.github.com";
const headers = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "fork-deploy-script",
};

async function api(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
  });
  const text = await res.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, ok: res.ok, body };
}

function sh(args) {
  console.log(`> ${args[0]} ${args.slice(1).join(" ").replace(/x-access-token:[^@]+@/g, "x-access-token:***@")}`);
  return execFileSync(args[0], args.slice(1), { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

(async () => {
  // 1. Create repository
  let r = await api("/user", {});
  if (!r.ok) throw new Error(`Failed to get user: ${r.status} ${JSON.stringify(r.body)}`);
  const login = r.body.login;
  console.log(`Authenticated as @${login}`);
  if (login.toLowerCase() !== OWNER.toLowerCase()) {
    throw new Error(`Token belongs to @${login}, not @${OWNER}. Use a token for the right account.`);
  }

  r = await api(`/repos/${OWNER}/${REPO}`, {});
  if (r.status === 404) {
    r = await api("/user/repos", {
      method: "POST",
      body: JSON.stringify({
        name: REPO,
        description: "Portfolio built with Next.js, TypeScript, Tailwind CSS.",
        homepage: `https://${REPO}`,
        private: false,
        has_issues: true,
        has_wiki: false,
        auto_init: false,
      }),
    });
    if (!r.ok) throw new Error(`Failed to create repo: ${r.status} ${JSON.stringify(r.body)}`);
    console.log(`Created repository ${r.body.full_name}`);
  } else if (!r.ok) {
    throw new Error(`Failed to check repo: ${r.status} ${JSON.stringify(r.body)}`);
  } else {
    console.log(`Repository ${r.body.full_name} already exists`);
  }

  // 2. Enable GitHub Pages with GitHub Actions as source
  r = await api(`/repos/${OWNER}/${REPO}/pages`, { method: "GET" });
  if (r.status === 404) {
    r = await api(`/repos/${OWNER}/${REPO}/pages`, {
      method: "POST",
      body: JSON.stringify({ build_type: "workflow" }),
    });
  } else if (r.ok && r.body.build_type !== "workflow") {
    r = await api(`/repos/${OWNER}/${REPO}/pages`, {
      method: "PUT",
      body: JSON.stringify({ build_type: "workflow" }),
    });
  }
  if (!r.ok) throw new Error(`Failed to configure Pages: ${r.status} ${JSON.stringify(r.body)}`);
  console.log("GitHub Pages source set to GitHub Actions");

  // 3. Push using a temporary authenticated remote (token never saved in git config)
  const authRemote = `https://x-access-token:${TOKEN}@github.com/${OWNER}/${REPO}.git`;
  sh(["git", "remote", "remove", "deploy-fork"]);
  sh(["git", "remote", "add", "deploy-fork", authRemote]);
  try {
    console.log(sh(["git", "push", "deploy-fork", "HEAD:main"]));
  } finally {
    sh(["git", "remote", "remove", "deploy-fork"]);
  }
  console.log("Pushed main branch");

  // 4. Wait for the deployment workflow to finish
  const started = Date.now();
  let last = "";
  while (Date.now() - started < 240000) {
    r = await api(`/repos/${OWNER}/${REPO}/actions/runs?per_page=5`);
    if (r.ok && r.body.workflow_runs && r.body.workflow_runs.length) {
      const run = r.body.workflow_runs[0];
      const line = `${run.name} #${run.run_number}: ${run.status} / ${run.conclusion || "running"}`;
      if (line !== last) { console.log(line); last = line; }
      if (run.status === "completed") {
        const pages = await api(`/repos/${OWNER}/${REPO}/pages`);
        console.log(`Site URL: ${pages.ok ? pages.body.html_url : `https://${REPO}`}`);
        if (run.conclusion !== "success") process.exitCode = 1;
        return;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  console.log("Workflow still running; check GitHub Actions for status.");
})().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
