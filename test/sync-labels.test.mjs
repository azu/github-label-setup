import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { syncLabels } from "../lib/sync-labels.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

/** Mock GitHub API. `routes` maps "METHOD /path?query" to a response, and the requests are recorded. */
const mockGitHub = (routes) => {
    const requests = [];
    mock.method(globalThis, "fetch", async (url, { method, body, headers }) => {
        const key = `${method} ${url.replace("https://api.github.com/repos/owner/repo", "")}`;
        assert.equal(headers.Authorization, "token TOKEN");
        requests.push(body ? [key, JSON.parse(body)] : [key]);
        const route = routes[key];
        assert.ok(route, `unexpected request: ${key}`);
        return route();
    });
    return requests;
};
const GET_LABELS = "GET /labels?page=1&per_page=100";
const sync = (labels, options) => syncLabels({ accessToken: "TOKEN", repo: "owner/repo", labels, ...options });

describe("syncLabels", () => {
    beforeEach(() => {
        mock.method(console, "info", () => {});
        mock.method(console, "warn", () => {});
    });
    afterEach(() => mock.restoreAll());

    it("creates a missing label, renames an alias, and deletes an unknown label", async () => {
        const requests = mockGitHub({
            [GET_LABELS]: () => json([
                { name: "bug", color: "ffffff", description: null },
                { name: "a/b", color: "000000", description: null }
            ]),
            "PATCH /labels/bug": () => json({}),
            "POST /labels": () => json({}, 201),
            "DELETE /labels/a%2Fb": () => new Response(null, { status: 204 })
        });
        await sync([
            { name: "Type: Bug", color: "ee0701", description: "Bug fixes", aliases: ["bug"] },
            { name: "Type: CI", color: "ffd412" }
        ]);
        assert.deepEqual(requests, [
            [GET_LABELS],
            ["PATCH /labels/bug", { new_name: "Type: Bug", color: "ee0701", description: "Bug fixes" }],
            ["POST /labels", { name: "Type: CI", color: "ffd412" }],
            ["DELETE /labels/a%2Fb"]
        ]);
    });

    it("moves issues to the expected label before deleting an alias", async () => {
        const requests = mockGitHub({
            [GET_LABELS]: () => json([
                { name: "Type: Bug", color: "ee0701", description: null },
                { name: "bug", color: "ee0701", description: null }
            ]),
            "GET /issues?labels=bug&state=all&page=1&per_page=100": () => json([
                { number: 1, labels: [{ name: "bug" }] },
                { number: 2, labels: [{ name: "bug" }, { name: "Type: Bug" }] }
            ]),
            "POST /issues/1/labels": () => json([]),
            "DELETE /labels/bug": () => new Response(null, { status: 204 })
        });
        await sync([{ name: "Type: Bug", color: "ee0701", aliases: ["bug"] }]);
        assert.deepEqual(requests.slice(2), [
            ["POST /issues/1/labels", { labels: ["Type: Bug"] }],
            ["DELETE /labels/bug"]
        ]);
    });

    it("reads all pages of labels", async () => {
        const labels = Array.from({ length: 101 }, (_, i) => ({ name: `label-${i}`, color: "ffffff", description: null }));
        mockGitHub({
            [GET_LABELS]: () => json(labels.slice(0, 100)),
            "GET /labels?page=2&per_page=100": () => json(labels.slice(100))
        });
        const diff = await sync([], { dryRun: true });
        assert.equal(diff.length, 101);
    });

    it("does not change anything with dryRun", async () => {
        const requests = mockGitHub({ [GET_LABELS]: () => json([]) });
        const diff = await sync([{ name: "Type: Bug", color: "ee0701" }], { dryRun: true });
        assert.equal(diff[0].type, "missing");
        assert.deepEqual(requests, [[GET_LABELS]]);
    });

    it("keeps unknown labels with allowAddedLabels", async () => {
        const requests = mockGitHub({ [GET_LABELS]: () => json([{ name: "custom", color: "ffffff" }]) });
        assert.deepEqual(await sync([], { allowAddedLabels: true }), []);
        assert.deepEqual(requests, [[GET_LABELS]]);
    });

    it("rejects invalid labels before sending a request", async () => {
        const requests = mockGitHub({});
        for (const label of [
            { color: "ffffff" },
            { name: "a".repeat(51) },
            { name: "🐛" },
            { name: "a", color: "#ffffff" },
            { name: "a", description: "🐛" },
            { name: "a", description: "a".repeat(101) },
            { name: "a", aliases: "b" },
            { name: "a", unknown: true }
        ]) {
            await assert.rejects(sync([label]), /Invalid label:/, JSON.stringify(label));
        }
        assert.deepEqual(requests, []);
    });

    it("reports the API error", async () => {
        mockGitHub({ [GET_LABELS]: () => json({ message: "Bad credentials" }, 401) });
        await assert.rejects(sync([]), /GET \/repos\/owner\/repo\/labels\?.* responded with 401: .*Bad credentials/);
    });
});
