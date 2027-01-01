import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

it("does not use remote.origin.url of the global git config", () => {
    const directory = mkdtempSync(join(tmpdir(), "github-label-setup-"));
    try {
        const globalConfig = join(directory, "gitconfig");
        writeFileSync(globalConfig, '[remote "origin"]\n\turl = https://github.com/owner/repo\n');
        execFileSync("git", ["init", "--quiet", directory]);
        const { status, stderr } = spawnSync(
            process.execPath,
            [require.resolve("../bin/cmd.mjs"), "--dry-run", "--token", "dummy"],
            { cwd: directory, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: globalConfig } }
        );
        assert.equal(status, 2);
        assert.match(stderr, /Couldn't find origin url/);
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});
