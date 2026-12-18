// SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
// SPDX-License-Identifier: MIT OR CC0-1.0

import assert from "node:assert/strict";
import test from "node:test";
import { collect, inventory, pending } from "./daily-trivy.js";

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
  assert.equal(findings.size, 0);
  collect(findings, sample("HIGH"), targets[0]);
  collect(findings, sample("CRITICAL", "example", "1.1"), targets[1]);
  assert.equal(findings.size, 1);
  const [issue] = findings.values();
  assert.equal(issue.severity, "CRITICAL");
  assert.equal(issue.affected.length, 2);
  collect(findings, sample("HIGH", "another"), targets[0]);
  assert.equal(findings.size, 2);
});

test("repeated scans respect bot markers on open and closed issues", () => {
  const findings = new Map();
  collect(findings, sample("HIGH"), targets[0]);
  const [item] = findings.values();
  const issue = {
    user: { login: "github-actions[bot]" },
    body: item.marker + "\nDetails",
  };
  assert.deepEqual(pending([item], []), [item]);
  for (const state of ["open", "closed"]) {
    assert.deepEqual(pending([item], [{ ...issue, state }]), []);
  }
  assert.deepEqual(pending([item], [{ ...issue, pull_request: {} }]), [item]);
  assert.deepEqual(pending([item], [{ ...issue, user: { login: "other" } }]), [
    item,
  ]);
});
