// SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
// SPDX-License-Identifier: MIT OR CC0-1.0

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

const image = "ghcr.io/project-anatomy/drift-isles";
const run = (cmd, ...args) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
    stdio: ["pipe", "pipe", "inherit"],
  });
const json = (...args) => JSON.parse(run(...args));

export function inventory(tags, inspect) {
  const targets = new Map();
  for (const tag of tags) {
    // Cosign stores referrers under sha256-* tags.
    if (/^sha256-[a-f0-9]{64}(\..*)?$/.test(tag)) continue;
    const index = inspect(tag);
    for (const arch of ["amd64", "arm64"]) {
      const digest = index.manifests?.find(
        ({ platform }) =>
          platform?.os === "linux" && platform.architecture === arch,
      )?.digest;
      if (!/^sha256:[a-f0-9]{64}$/.test(digest)) {
        throw new Error(`Missing linux/${arch} in ${tag}`);
      }
      if (!targets.has(digest)) targets.set(digest, { arch, digest, tags: [] });
      targets.get(digest).tags.push(tag);
    }
  }
  if (!targets.size) throw new Error("No published images found");
  return [...targets.values()];
}

export function collect(findings, results, target) {
  for (const result of results) {
    for (const vuln of result.Vulnerabilities ?? []) {
      if (!["HIGH", "CRITICAL"].includes(vuln.Severity)) continue;
      const id = vuln.VulnerabilityID.toUpperCase();
      const key = JSON.stringify([id, result.Type, vuln.PkgName]);
      const hash = createHash("sha256").update(key).digest("hex");
      const marker = `<!-- drift-trivy:${hash} -->`;
      if (!findings.has(marker)) {
        findings.set(marker, {
          marker,
          id,
          type: result.Type,
          name: vuln.PkgName,
          severity: vuln.Severity,
          affected: [],
        });
      }
      const issue = findings.get(marker);
      if (vuln.Severity === "CRITICAL") issue.severity = "CRITICAL";
      issue.affected.push({
        ...target,
        version: vuln.InstalledVersion,
        fix: vuln.FixedVersion || "No fix listed",
      });
    }
  }
}

function scan() {
  const { Tags } = json("skopeo", "list-tags", "docker://" + image);
  const targets = inventory(Tags, (tag) =>
    json("skopeo", "inspect", "--raw", `docker://${image}:${tag}`),
  );
  const findings = new Map();
  const frontend = new Map();
  const reports = [];
  const failures = [];
  const options = ["--scanners", "vuln", "--no-progress", "--format", "json"];
  for (const target of targets) {
    const { arch, digest, tags } = target;
    console.log(`Scanning ${tags.join(", ")} linux/${arch} ${digest}`);
    try {
      const report = json(
        "trivy",
        "image",
        ...options,
        "--image-src",
        "remote",
        "--platform",
        "linux/" + arch,
        image + "@" + digest,
      );
      const config = report.Metadata.ImageConfig;
      if (
        config.architecture !== arch ||
        !report.Results?.some(
          (r) => r.Type === "gobinary" && r.Packages?.length,
        )
      ) {
        throw new Error("Missing Go inventory or unexpected architecture");
      }
      collect(findings, report.Results, target);
      reports.push(report);
      const revision =
        config.config.Labels["org.opencontainers.image.revision"];
      if (!/^[a-f0-9]{40}$/.test(revision))
        throw new Error("Invalid source revision");
      if (!frontend.has(revision)) {
        const dir = join("audit", revision);
        mkdirSync(dir, { recursive: true });
        writeFileSync(
          join(dir, "package-lock.json"),
          run("git", "show", revision + ":package-lock.json"),
        );
        const npm = json("trivy", "fs", ...options, dir);
        if (!npm.Results?.some((r) => r.Type === "npm" && r.Packages?.length)) {
          throw new Error("Missing npm inventory");
        }
        frontend.set(revision, npm);
        reports.push(npm);
      }
      collect(findings, frontend.get(revision).Results, target);
    } catch (error) {
      console.error(error.message);
      failures.push(digest);
    }
  }
  const issues = [...findings.values()];
  writeFileSync("findings.json", JSON.stringify(issues));
  console.log(
    `${targets.length} manifests, ${frontend.size} lockfiles, ${issues.length} HIGH or CRITICAL findings`,
  );
  if (failures.length)
    throw new Error("Incomplete scan for " + failures.join(", "));
  const combined = {
    ...reports[0],
    ArtifactName: image,
    Results: reports.flatMap((r) => r.Results),
  };
  writeFileSync("audit/report.json", JSON.stringify(combined));
  run(
    "trivy",
    "convert",
    "--format",
    "sarif",
    "--output",
    "daily.sarif",
    "audit/report.json",
  );
}

export function pending(findings, issues) {
  const known = new Set();
  for (const issue of issues) {
    if (issue.pull_request || issue.user.login !== "github-actions[bot]")
      continue;
    const marker = issue.body?.match(/<!-- drift-trivy:[a-f0-9]{64} -->/);
    if (marker) known.add(marker[0]);
  }
  return findings.filter((f) => !known.has(f.marker));
}

function notify() {
  const findings = JSON.parse(readFileSync("findings.json", "utf8"));
  if (!findings.length) return;
  const repo = process.env.GITHUB_REPOSITORY;
  const path = "repos/" + repo + "/issues";
  const issues = json(
    "gh",
    "api",
    "--paginate",
    "--slurp",
    path + "?state=all&per_page=100",
  ).flat();
  for (const f of pending(findings, issues)) {
    const title = `[Trivy] ${f.severity} ${f.id} in ${f.type}/${f.name}`;
    const rows = f.affected.map(
      (a) =>
        `- linux/${a.arch} · ${a.tags.join(", ")} · ${a.digest} · installed ${a.version} · fix: ${a.fix}`,
    );
    const body = [
      f.marker,
      "",
      "Trivy detected this vulnerability in " + image + ".",
      "",
      "Affected images at detection",
      "",
      ...rows,
      "",
      `[Scan run](https://github.com/${repo}/actions/runs/${process.env.GITHUB_RUN_ID})`,
    ].join("\n");
    console.log(
      run(
        "gh",
        "api",
        path,
        "-f",
        "title=" + title,
        "-f",
        "body=" + body,
        "--jq",
        ".html_url",
      ),
    );
  }
}

if (process.argv[2] === "scan") scan();
if (process.argv[2] === "notify") notify();
