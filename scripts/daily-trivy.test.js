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
