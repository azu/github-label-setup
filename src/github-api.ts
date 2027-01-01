export interface Label {
    name: string;
    color?: string;
    description?: string | null;
}

export interface Issue {
    number: number;
    labels: { name: string }[];
}

const API_ORIGIN = "https://api.github.com";
const PER_PAGE = 100;

export const createGitHubApi = ({ accessToken, repo }: { accessToken: string; repo: string }) => {
    const request = async (method: string, path: string, body?: unknown) => {
        const endpoint = `/repos/${repo}${path}`;
        const response = await fetch(`${API_ORIGIN}${endpoint}`, {
            method,
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `token ${accessToken}`,
                "User-Agent": "github-label-setup",
                ...(body ? { "Content-Type": "application/json" } : {})
            },
            body: body ? JSON.stringify(body) : undefined
        });
        if (!response.ok) {
            throw new Error(`${method} ${endpoint} responded with ${response.status}: ${await response.text()}`);
        }
        return response.status === 204 ? undefined : response.json();
    };
    const getAllPages = async <T>(path: string, query: Record<string, string> = {}): Promise<T[]> => {
        const items: T[] = [];
        for (let page = 1; ; page++) {
            const params = new URLSearchParams({ ...query, page: String(page), per_page: String(PER_PAGE) });
            const pageItems = await request("GET", `${path}?${params}`) as T[];
            items.push(...pageItems);
            if (pageItems.length < PER_PAGE) {
                return items;
            }
        }
    };
    return {
        getLabels: () => getAllPages<Label & { color: string }>("/labels"),
        // GitHub returns both issues and pull requests
        getLabeledIssues: (labelName: string) => getAllPages<Issue>("/issues", { labels: labelName, state: "all" }),
        createLabel: (label: Label) => request("POST", "/labels", label),
        updateLabel: (currentName: string, { name, ...rest }: Label) =>
            request("PATCH", `/labels/${encodeURIComponent(currentName)}`, { ...rest, new_name: name }),
        deleteLabel: (labelName: string) => request("DELETE", `/labels/${encodeURIComponent(labelName)}`),
        addLabelToIssue: (issueNumber: number, labelName: string) =>
            request("POST", `/issues/${issueNumber}/labels`, { labels: [labelName] })
    };
};
