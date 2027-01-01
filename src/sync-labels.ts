import { createGitHubApi } from "./github-api.js";
import { calculateLabelDiff, stringifyLabelDiff, type LabelDiff } from "./label-diff.js";
import { assertValidLabels } from "./validate-labels.js";

const applyLabelDiff = async (api: ReturnType<typeof createGitHubApi>, entry: LabelDiff) => {
    switch (entry.type) {
        case "missing":
            return api.createLabel(entry.expected);
        case "changed":
            return api.updateLabel(entry.name, entry.expected);
        case "merge": {
            // Move the issues to the expected label before deleting the old one
            const expectedName = entry.expected.name;
            for (const issue of await api.getLabeledIssues(entry.name)) {
                if (!issue.labels.some((label) => label.name === expectedName)) {
                    await api.addLabelToIssue(issue.number, expectedName);
                }
            }
            return api.deleteLabel(entry.name);
        }
        case "added":
            return api.deleteLabel(entry.name);
    }
};

/**
 * Synchronise the labels of a GitHub repository.
 * The behavior follows github-label-sync: https://github.com/Financial-Times/github-label-sync
 */
export const syncLabels = async ({ accessToken, repo, labels, dryRun = false, allowAddedLabels = false }: {
    accessToken: string;
    repo: string;
    labels: unknown;
    dryRun?: boolean;
    allowAddedLabels?: boolean;
}): Promise<LabelDiff[]> => {
    console.info("Validating provided labels");
    assertValidLabels(labels);
    const api = createGitHubApi({ accessToken, repo });
    console.info("Fetching labels from GitHub");
    const diff = calculateLabelDiff(await api.getLabels(), labels, allowAddedLabels);
    for (const entry of diff) {
        console.info(stringifyLabelDiff(entry));
    }
    if (diff.length === 0) {
        console.info("Labels are already up to date");
        return diff;
    }
    if (dryRun) {
        console.warn("This is a dry run. No changes have been made on GitHub");
        return diff;
    }
    console.info("Applying label changes, please wait…");
    // One at a time: a merge needs the renamed label to exist, and GitHub asks to avoid concurrent requests
    // https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api
    for (const entry of diff) {
        await applyLabelDiff(api, entry);
    }
    console.info("Labels updated");
    return diff;
};
