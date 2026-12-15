import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "chavy7";
const TOKEN = process.env.GITHUB_TOKEN || "";
const README_PATH = path.resolve(process.cwd(), "README.md");
const START_MARKER = "<!-- PUBLIC-REPOS:START -->";
const END_MARKER = "<!-- PUBLIC-REPOS:END -->";
const MAX_REPOS = Number(process.env.MAX_REPOS || "12");

function escapeCell(text) {
  return String(text || "—")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();
}

async function fetchPublicRepos() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": `${USERNAME}-profile-sync`,
  };
  if (TOKEN) {
    headers.Authorization = `Bearer ${TOKEN}`;
  }

  const res = await fetch(
    `https://api.github.com/users/${encodeURIComponent(USERNAME)}/repos?type=owner&sort=updated&per_page=100`,
    { headers },
  );

  if (!res.ok) {
    throw new Error(`GitHub API error: ${res.status} ${res.statusText}`);
  }

  const repos = await res.json();
  return repos
    .filter(
      (repo) =>
        !repo.private &&
        !repo.fork &&
        !repo.archived &&
        repo.name.toLowerCase() !== USERNAME.toLowerCase(),
    )
    .sort((a, b) => {
      if (b.stargazers_count !== a.stargazers_count) {
        return b.stargazers_count - a.stargazers_count;
      }
      return new Date(b.pushed_at).getTime() - new Date(a.pushed_at).getTime();
    })
    .slice(0, MAX_REPOS);
}

function renderTable(repos) {
  if (repos.length === 0) {
    return "> 公开仓库由 GitHub Actions 自动同步；后续上传的 Public 开源项目会自动列在此处。";
  }

  const header = [
    "| 项目 | 简介 | 语言 | Stars |",
    "| :--- | :--- | :--- | :---: |",
  ];

  const rows = repos.map((repo) => {
    const name = `**[${escapeCell(repo.name)}](${repo.html_url})**`;
    const desc = escapeCell(repo.description || "暂无简介");
    const lang = repo.language ? `\`${escapeCell(repo.language)}\`` : "—";
    const stars = repo.stargazers_count > 0 ? `${repo.stargazers_count}` : "0";
    return `| ${name} | ${desc} | ${lang} | ${stars} |`;
  });

  return [...header, ...rows].join("\n");
}

async function main() {
  const readme = fs.readFileSync(README_PATH, "utf8");
  const startIdx = readme.indexOf(START_MARKER);
  const endIdx = readme.indexOf(END_MARKER);

  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error("Could not find PUBLIC-REPOS markers in README.md");
  }

  const repos = await fetchPublicRepos();
  const rendered = renderTable(repos);
  const nextReadme =
    readme.slice(0, startIdx + START_MARKER.length) +
    "\n" +
    rendered +
    "\n" +
    readme.slice(endIdx);

  if (nextReadme !== readme) {
    fs.writeFileSync(README_PATH, nextReadme, "utf8");
    console.log(`Updated README.md with ${repos.length} public repo(s).`);
  } else {
    console.log(`README.md is already up to date (${repos.length} public repo(s)).`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
