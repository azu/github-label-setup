import type { Label } from "./github-api.js";

export interface LabelInfo {
    name: string;
    color?: string;
    description?: string;
    aliases?: string[];
    delete?: boolean;
}

export type LabelDiff =
    | { type: "missing"; name: string; actual: null; expected: Label }
    | { type: "changed" | "merge"; name: string; actual: Label; expected: Label }
    | { type: "added"; name: string; actual: Label; expected: null };

const toLabel = (name: string, color: string | undefined, description: string): Label => {
    return description ? { name, color, description } : { name, color };
};

/**
 * Calculate the changes that turn `currentLabels` into `configuredLabels`.
 * Label names and aliases are case-insensitive, as they are on GitHub.
 */
export const calculateLabelDiff = (
    currentLabels: Label[],
    configuredLabels: LabelInfo[],
    allowAddedLabels = false
): LabelDiff[] => {
    const diff: LabelDiff[] = [];
    const resolvedLabels = new Set<Label>();
    const addedEntry = (label: Label): LabelDiff => ({
        type: "added",
        name: label.name,
        actual: toLabel(label.name, label.color, label.description?.trim() ?? ""),
        expected: null
    });
    for (const configured of configuredLabels) {
        const name = configured.name.toLowerCase();
        const aliases = (configured.aliases ?? []).map((alias) => alias.toLowerCase());
        // The same name comes first: it is updated in place, and the aliases are merged into it
        const matches = new Set([
            ...currentLabels.filter((label) => label.name.toLowerCase() === name),
            ...currentLabels.filter((label) => aliases.includes(label.name.toLowerCase()))
        ]);
        if (matches.size === 0 && !configured.delete) {
            diff.push({
                type: "missing",
                name: configured.name,
                actual: null,
                expected: toLabel(configured.name, configured.color, configured.description?.trim() ?? "")
            });
        }
        [...matches].forEach((current, index) => {
            resolvedLabels.add(current);
            if (configured.delete) {
                diff.push(addedEntry(current));
                return;
            }
            const currentDescription = current.description?.trim() ?? "";
            // Keep the current description if the configuration does not define it
            const description = configured.description?.trim() ?? currentDescription;
            if (
                configured.name === current.name &&
                configured.color === current.color &&
                description === currentDescription
            ) {
                return;
            }
            const hasDescription = description !== "" || currentDescription !== "";
            diff.push({
                type: index === 0 ? "changed" : "merge",
                name: current.name,
                actual: {
                    name: current.name,
                    color: current.color,
                    ...(hasDescription ? { description: currentDescription } : {})
                },
                // An empty description is sent to clear the current one
                expected: {
                    name: configured.name,
                    color: configured.color,
                    ...(hasDescription ? { description } : {})
                }
            });
        });
    }
    if (!allowAddedLabels) {
        diff.push(...currentLabels.filter((label) => !resolvedLabels.has(label)).map(addedEntry));
    }
    return diff;
};

export const stringifyLabelDiff = (entry: LabelDiff): string => {
    switch (entry.type) {
        case "missing":
            return `Missing: the "${entry.name}" label is missing from the repo. It will be created.`;
        case "changed":
        case "merge": {
            const { name, color, description } = entry.expected;
            return `Changed: the "${entry.name}" label in the repo is out of date. It will be updated to "${name}" with color "#${color}"${description ? ` and description "${description}"` : ""}.`;
        }
        case "added":
            return `Added: the "${entry.name}" label in the repo is not expected. It will be deleted.`;
    }
};
