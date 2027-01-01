import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { it } from "node:test";
import { parseGitHubRepository } from "../lib/github-label-setup.js";
import { assertValidLabels } from "../lib/validate-labels.js";

const require = createRequire(import.meta.url);

it("parses GitHub remote URLs", () => {
    for (const url of [
        "git@github.com:owner/repo.git",
        "https://github.com/owner/repo\n",
        "https://github.com/owner/repo.git",
        "ssh://git@github.com:22/owner/repo.git"
    ]) {
        assert.equal(parseGitHubRepository(url), "owner/repo", url);
    }
    assert.equal(parseGitHubRepository("https://example.com/owner/repo"), undefined);
});

it("has valid default labels", () => {
    assertValidLabels(require("../labels.json"));
});

it("prints the version from the command", () => {
    const output = execFileSync(process.execPath, [require.resolve("../bin/cmd.mjs"), "--version"], { encoding: "utf8" });
    assert.equal(output.trim(), require("../package.json").version);
});
