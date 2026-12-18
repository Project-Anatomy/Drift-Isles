// SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
// SPDX-License-Identifier: MIT OR CC0-1.0

import childProcess from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

const image = "ghcr.io/project-anatomy/drift-isles";
const run = (cmd, ...args) =>
  childProcess.execFileSync(cmd, args, {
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

const levels = ["UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL"];
const actionable = (severity) => ["HIGH", "CRITICAL"].includes(severity);

export function collect(findings, results, target) {
  for (const result of results) {
    for (const vuln of result.Vulnerabilities ?? []) {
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
      if (levels.indexOf(vuln.Severity) > levels.indexOf(issue.severity))
        issue.severity = vuln.Severity;
      issue.affected.push({
        ...target,
        version: vuln.InstalledVersion,
        fix: vuln.FixedVersion || "No fix listed",
      });
    }
  }
}

export function scan() {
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
  writeFileSync(
    "findings.json",
    JSON.stringify({
      findings: issues,
      complete: failures.length === 0,
    }),
  );
  console.log(
    `${targets.length} manifests, ${frontend.size} lockfiles, ${issues.filter((f) => actionable(f.severity)).length} HIGH or CRITICAL findings`,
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

function details(f, issue, runUrl) {
  const title = `[Trivy] ${f.severity} ${f.id} in ${f.type}/${f.name}`;
  const rows = f.affected
    .map(
      (a) =>
        `- linux/${a.arch} · ${[...a.tags].sort().join(", ")} · ${a.digest} · installed ${a.version} · fix: ${a.fix}`,
    )
    .sort();
  const summary = [
    "<!-- trivy-status -->",
    `**Current severity** ${f.severity}`,
    "",
    "Affected images in " + image,
    "",
    ...rows,
  ].join("\n");
  const previous = issue?.body ?? f.marker;
  const block = /<!-- trivy-status -->[\s\S]*?<!-- end-trivy-status -->/;
  const next =
    summary + "\n\n[Scan run](" + runUrl + ")\n<!-- end-trivy-status -->";
  // Preserve notes outside the generated section and avoid daily timestamp edits.
  const body = previous.includes(summary + "\n\n[Scan run]")
    ? previous
    : block.test(previous)
      ? previous.replace(block, () => next)
      : previous + "\n\n" + next;

  const current = (issue?.labels ?? []).map((label) => label.name);
  const labels = new Set(current.filter((name) => !actionable(name)));
  labels.add("security");
  labels.add("trivy");
  if (actionable(f.severity)) labels.add(f.severity);
  const patch = {};
  if (title !== issue?.title) patch.title = title;
  if (body !== previous) patch.body = body;
  if (
    current.length !== labels.size ||
    current.some((name) => !labels.has(name))
  )
    patch.labels = [...labels];
  return patch;
}

export function planChanges(report, issues, runUrl) {
  const known = new Map();
  for (const issue of issues) {
    if (issue.pull_request || issue.user?.login !== "github-actions[bot]")
      continue;
    const marker = issue.body?.match(/<!-- drift-trivy:[a-f0-9]{64} -->/)?.[0];
    if (marker && (!known.has(marker) || issue.state === "open"))
      known.set(marker, issue);
  }

  const create = [];
  const updates = [];
  for (const finding of report.findings) {
    const issue = known.get(finding.marker);
    known.delete(finding.marker);
    const urgent = actionable(finding.severity);
    if (!issue) {
      if (urgent) create.push(details(finding, null, runUrl));
      continue;
    }
    // A partial scan cannot establish the maximum severity across all images.
    const patch = report.complete ? details(finding, issue, runUrl) : {};
    if (urgent && issue.state === "closed") {
      patch.state = "open";
      patch.state_reason = "reopened";
    }
    if (Object.keys(patch).length)
      updates.push({ number: issue.number, patch });
  }
  if (report.complete) {
    for (const issue of known.values()) {
      if (issue.state === "open")
        updates.push({
          number: issue.number,
          patch: { state: "closed", state_reason: "completed" },
        });
    }
  }
  return { create, updates };
}

function writeIssue(path, method, payload) {
  const url = childProcess.execFileSync(
    "gh",
    ["api", path, "--method", method, "--input", "-", "--jq", ".html_url"],
    { encoding: "utf8", input: JSON.stringify(payload) },
  );
  console.log(url.trim());
}

export function notify() {
  const report = JSON.parse(readFileSync("findings.json", "utf8"));
  report.complete =
    report.complete === true && process.env.SCAN_OUTCOME === "success";
  const repo = process.env.GITHUB_REPOSITORY;
  const path = "repos/" + repo + "/issues";
  const issues = json(
    "gh",
    "api",
    "--paginate",
    "--slurp",
    path + "?state=all&per_page=100",
  ).flat();
  const runUrl = `https://github.com/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}`;
  const { create, updates } = planChanges(report, issues, runUrl);
  console.log(`Issue changes: ${create.length} new, ${updates.length} updates`);
  for (const { number, patch } of updates)
    writeIssue(path + "/" + number, "PATCH", patch);
  for (const payload of create) writeIssue(path, "POST", payload);
}

if (process.argv[2] === "scan") scan();
if (process.argv[2] === "notify") notify();
