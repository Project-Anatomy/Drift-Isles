// SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
// SPDX-License-Identifier: MIT OR CC0-1.0

import assert from "node:assert/strict";
import test from "node:test";
import { collect, inventory, planChanges } from "./daily-trivy.js";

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
  const observed = new Set();
  collect(findings, sample("MEDIUM"), targets[0], observed);
  assert.equal(findings.size, 0);
  collect(findings, sample("HIGH"), targets[0], observed);
  collect(findings, sample("CRITICAL", "example", "1.1"), targets[1], observed);
  assert.equal(findings.size, 1);
  const [issue] = findings.values();
  assert.equal(issue.severity, "CRITICAL");
  assert.equal(issue.affected.length, 2);
  collect(findings, sample("HIGH", "another"), targets[0], observed);
  assert.equal(findings.size, 2);
});

function report(severity, target = targets[0], complete = true) {
  const findings = new Map();
  const observed = new Set();
  if (severity) collect(findings, sample(severity), target, observed);
  return {
    findings: [...findings.values()],
    observed: [...observed],
    complete,
  };
}

const high = report("HIGH");
const issue = {
  number: 42,
  state: "open",
  user: { login: "github-actions[bot]" },
  body: "Maintainer notes\n" + high.findings[0].marker + "\nDetails",
};
const closed = { ...issue, state: "closed" };
const unchanged = { create: [], updates: [] };

test("creates once, closes on a clean scan and reopens the original issue on recurrence", () => {
  assert.deepEqual(planChanges(high, []), {
    create: high.findings,
    updates: [],
  });
  assert.deepEqual(planChanges(high, [issue]), unchanged);
  assert.deepEqual(planChanges(report(), [issue]), {
    create: [],
    updates: [{ number: 42, state: "closed", reason: "completed" }],
  });
  assert.deepEqual(planChanges(report(), [closed]), unchanged);
  const recurrence = report("CRITICAL", targets[1]);
  assert.deepEqual(planChanges(recurrence, [closed]), {
    create: [],
    updates: [{ number: 42, state: "open", reason: "reopened" }],
  });
  assert.deepEqual(planChanges(recurrence, [issue]), unchanged);
});

test("partial scans and severity downgrades cannot close issues", () => {
  assert.deepEqual(
    planChanges(report(null, targets[0], false), [issue]),
    unchanged,
  );
  assert.deepEqual(
    planChanges(report("MEDIUM", targets[1]), [issue]),
    unchanged,
  );
  assert.deepEqual(planChanges(report("LOW"), [closed]), unchanged);
  assert.deepEqual(
    planChanges({ ...high, complete: false }, [closed]).updates[0].state,
    "open",
  );
});

test("ignores unrelated issues and pull requests", () => {
  const others = [
    { ...issue, pull_request: {} },
    { ...issue, user: { login: "other" } },
    { ...issue, body: "Other automation" },
  ];
  assert.deepEqual(planChanges(report(), others), unchanged);
  assert.deepEqual(planChanges(high, others).create, high.findings);
});
