// SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
// SPDX-License-Identifier: MIT OR CC0-1.0

import assert from "node:assert/strict";
import test from "node:test";
import childProcess from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  collect,
  inventory,
  planChanges,
  scan,
  notify,
} from "./daily-trivy.js";

const index = {
  manifests: ["amd64", "arm64"].map((architecture, i) => ({
    platform: { os: "linux", architecture },
    digest: "sha256:" + String(i).repeat(64),
  })),
};
const targets = inventory(["v1.1.0", "latest"], () => index);

test("deduplicates aliases and skips Cosign referrers", () => {
  const tags = ["v1.1.0", "latest", "sha256-" + "a".repeat(64)];
  const images = inventory(tags, (tag) => {
    assert.ok(!tag.startsWith("sha256-"));
    return index;
  });
  assert.equal(images.length, 2);
  assert.deepEqual(images[0].tags, ["v1.1.0", "latest"]);
  assert.throws(() => inventory([], () => index));
  assert.throws(() => inventory(["latest"], () => ({ manifests: [] })));
});

function sample(severity, name = "example", version = "1.0") {
  return [
    {
      Type: "npm",
      Vulnerabilities: [
        {
          VulnerabilityID: "CVE-2026-0001",
          PkgName: name,
          InstalledVersion: version,
          Severity: severity,
        },
      ],
    },
  ];
}

test("tracks one advisory per package across architectures, versions and severity changes", () => {
  const findings = new Map();
  collect(findings, sample("MEDIUM"), targets[0]);
  assert.equal(findings.size, 1);
  collect(findings, sample("HIGH"), targets[0]);
  collect(findings, sample("CRITICAL", "example", "1.1"), targets[1]);
  assert.equal(findings.size, 1);
  const [issue] = findings.values();
  assert.equal(issue.severity, "CRITICAL");
  assert.equal(issue.affected.length, 3);
  collect(findings, sample("HIGH", "another"), targets[0]);
  assert.equal(findings.size, 2);
});

function report(severity, target = targets[0], complete = true) {
  const findings = new Map();
  if (severity) collect(findings, sample(severity), target);
  return {
    findings: [...findings.values()],
    complete,
  };
}

const high = report("HIGH");
const critical = report("CRITICAL", targets[1]);
const unchanged = { create: [], updates: [] };
const [created] = planChanges(high, [], "first").create;
const issue = {
  number: 42,
  state: "open",
  user: { login: "github-actions[bot]" },
  title: created.title,
  body: "Maintainer notes\n" + created.body,
  labels: [...created.labels, "bug"].map((name) => ({ name })),
};
const closed = { ...issue, state: "closed" };

test("labels new findings and skips unchanged scans", () => {
  assert.deepEqual(created.labels, ["security", "trivy", "HIGH"]);
  assert.deepEqual(planChanges(critical, []).create[0].labels, [
    "security",
    "trivy",
    "CRITICAL",
  ]);
  assert.deepEqual(planChanges(high, [issue], "later"), unchanged);
  assert.deepEqual(planChanges(report("MEDIUM"), []), unchanged);
});

test("updates severity in both directions without dropping other labels or notes", () => {
  const { patch } = planChanges(critical, [issue], "second").updates[0];
  assert.deepEqual(patch.labels, ["security", "trivy", "bug", "CRITICAL"]);
  assert.match(patch.title, /CRITICAL/);
  assert.match(patch.body, /Maintainer notes/);
  assert.match(patch.body, /linux\/arm64/);
  assert.doesNotMatch(patch.body, /linux\/amd64/);
  const escalated = {
    ...issue,
    ...patch,
    labels: patch.labels.map((name) => ({ name })),
  };
  const downgrade = planChanges(high, [escalated], "third").updates[0].patch;
  assert.deepEqual(downgrade.labels, ["security", "trivy", "bug", "HIGH"]);
  assert.match(downgrade.title, /HIGH/);
  assert.deepEqual(planChanges(critical, [escalated], "third"), unchanged);
});

test("closes on resolution and reopens the same issue with current labels", () => {
  assert.deepEqual(planChanges(report(), [issue]).updates, [
    { number: 42, patch: { state: "closed", state_reason: "completed" } },
  ]);
  assert.deepEqual(planChanges(report(), [closed]), unchanged);
  const recurrence = planChanges(critical, [closed], "latest");
  assert.equal(recurrence.create.length, 0);
  const [{ number, patch }] = recurrence.updates;
  assert.equal(number, 42);
  assert.equal(patch.state, "open");
  assert.equal(patch.state_reason, "reopened");
  assert.ok(patch.labels.includes("CRITICAL"));
});

test("downgrades below HIGH remove stale severity labels without closing", () => {
  const { patch } = planChanges(report("LOW"), [issue], "later").updates[0];
  assert.deepEqual(patch.labels, ["security", "trivy", "bug"]);
  assert.match(patch.title, /LOW/);
  assert.equal(patch.state, undefined);
});

test("partial scans never close or downgrade an issue", () => {
  assert.deepEqual(
    planChanges(report(null, targets[0], false), [issue]),
    unchanged,
  );
  assert.deepEqual(
    planChanges(report("MEDIUM", targets[1], false), [issue]),
    unchanged,
  );
  assert.equal(
    planChanges({ ...high, complete: false }, [closed]).updates[0].patch.state,
    "open",
  );
});

test("repairs legacy issues and ignores unrelated issues and pull requests", () => {
  const legacy = {
    ...issue,
    labels: [],
    body: high.findings[0].marker + "\nLegacy notes",
  };
  const { patch } = planChanges(high, [legacy], "new").updates[0];
  assert.deepEqual(patch.labels, created.labels);
  assert.match(patch.body, /Legacy notes/);
  const others = [
    { ...issue, pull_request: {} },
    { ...issue, user: { login: "other" } },
    { ...issue, body: "Other automation" },
  ];
  assert.deepEqual(planChanges(report(), others), unchanged);
  assert.deepEqual(planChanges(high, others, "first").create, [created]);
});

// Exercise the actual scan and notification paths in a disposable workspace.
// Only external commands are simulated. No registry or GitHub credentials are used.
function sandbox(t, execute) {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "drift-audit-"));
  const previous = process.env;
  t.after(() => {
    process.chdir(cwd);
    process.env = previous;
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  process.env = {
    GITHUB_REPOSITORY: "example/atlas",
    GITHUB_RUN_ID: "123",
    SCAN_OUTCOME: "success",
  };
  t.mock.method(childProcess, "execFileSync", execute);
}

const readJSON = (file) => JSON.parse(readFileSync(file, "utf8"));
const revision = "a".repeat(40);

function fakeScan(t, fault) {
  const images = [];
  let lockfiles = 0;
  sandbox(t, (cmd, args) => {
    const [action] = args;
    if (cmd === "skopeo" && action === "list-tags")
      return JSON.stringify({ Tags: ["latest", "v1.1.0"] });
    if (cmd === "skopeo" && action === "inspect") return JSON.stringify(index);
    if (cmd === "git") {
      assert.deepEqual(args, ["show", revision + ":package-lock.json"]);
      return '{"lockfileVersion":3}';
    }
    assert.equal(cmd, "trivy");
    if (action === "image") {
      const arch = args[args.indexOf("--platform") + 1].split("/")[1];
      images.push(arch);
      const broken = arch === "arm64";
      const ref = targets.find((target) => target.arch === arch);
      assert.equal(
        args.at(-1),
        "ghcr.io/project-anatomy/drift-isles@" + ref.digest,
      );
      const config = {
        Labels: {
          "org.opencontainers.image.revision":
            broken && fault === "revision" ? "../untrusted" : revision,
        },
      };
      return JSON.stringify({
        Metadata: { ImageConfig: { architecture: arch, config } },
        Results:
          broken && fault === "go"
            ? []
            : [{ Type: "gobinary", Packages: [{ Name: "stdlib" }] }],
      });
    }
    if (action === "fs") {
      lockfiles++;
      assert.equal(
        readJSON(join(args.at(-1), "package-lock.json")).lockfileVersion,
        3,
      );
      return JSON.stringify({
        Results:
          fault === "npm"
            ? []
            : [{ ...sample("HIGH")[0], Packages: [{ Name: "example" }] }],
      });
    }
    assert.deepEqual(args, [
      "convert",
      "--format",
      "sarif",
      "--output",
      "daily.sarif",
      "audit/report.json",
    ]);
    return "";
  });
  return { images, lockfiles: () => lockfiles };
}

test("scans both digests once, reuses the source lockfile and combines SARIF input", (t) => {
  const calls = fakeScan(t);
  scan();
  assert.deepEqual(calls.images, ["amd64", "arm64"]);
  assert.equal(calls.lockfiles(), 1);
  const report = readJSON("findings.json");
  assert.equal(report.complete, true);
  assert.equal(report.findings.length, 1);
  assert.deepEqual(
    report.findings[0].affected.map((a) => a.arch),
    ["amd64", "arm64"],
  );
  assert.deepEqual(
    readJSON("audit/report.json").Results.map((r) => r.Type),
    ["gobinary", "npm", "gobinary"],
  );
  assert.equal(
    childProcess.execFileSync.mock.calls.at(-1).arguments[1][0],
    "convert",
  );
});

for (const fault of ["go", "revision", "npm"]) {
  test(
    "rejects an incomplete scan with invalid " + fault + " metadata",
    (t) => {
      const calls = fakeScan(t, fault);
      assert.throws(scan, /Incomplete scan/);
      assert.deepEqual(calls.images, ["amd64", "arm64"]);
      const report = readJSON("findings.json");
      assert.equal(report.complete, false);
      assert.equal(report.findings.length, fault === "npm" ? 0 : 1);
      assert.equal(existsSync("audit/report.json"), false);
    },
  );
}

test("posts once, preserves the original issue across pages and gates closure on scan success", (t) => {
  const writes = [];
  const path = "repos/example/atlas/issues";
  let existing;
  sandbox(t, (cmd, args, options) => {
    assert.equal(cmd, "gh");
    if (args.includes("--paginate")) {
      assert.deepEqual(args, [
        "api",
        "--paginate",
        "--slurp",
        path + "?state=all&per_page=100",
      ]);
      return JSON.stringify([[], existing ? [existing] : []]);
    }
    const payload = JSON.parse(options.input);
    const method = args[3];
    writes.push(method);
    if (method === "POST") {
      assert.equal(args[1], path);
      assert.equal(existing, undefined);
      assert.match(payload.body, /example\/atlas\/actions\/runs\/123/);
      existing = { ...issue, body: payload.body };
    } else {
      assert.equal(args[1], path + "/42");
      Object.assign(existing, payload);
    }
    return "https://github.com/example/atlas/issues/42";
  });
  const send = (value) => {
    writeFileSync("findings.json", JSON.stringify(value));
    notify();
  };
  send(high);
  send(high);
  process.env.SCAN_OUTCOME = "failure";
  send(report());
  assert.deepEqual(writes, ["POST"]);
  process.env.SCAN_OUTCOME = "success";
  send(report());
  assert.equal(existing.state_reason, "completed");
  send(critical);
  assert.equal(existing.state_reason, "reopened");
  assert.ok(existing.labels.includes("CRITICAL"));
  assert.deepEqual(writes, ["POST", "PATCH", "PATCH"]);
});
