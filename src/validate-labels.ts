import type { LabelInfo } from "./label-diff.js";

// GitHub rejects a label name that has only native emoji
const ONLY_EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[\u200D\uFE0F\u{E0020}-\u{E007F}]|\s)+$/u;
// GitHub rejects a description that has 4-byte Unicode characters
const FOUR_BYTE_UNICODE = /[\u{10000}-\u{10FFFF}]/u;
const COLOR = /^[a-f0-9]{6}$/i;
const KNOWN_PROPERTIES = ["name", "color", "description", "delete", "aliases"];

const validateName = (property: string, value: unknown): string[] => {
    if (typeof value !== "string") {
        return [`${property} must be string`];
    }
    return [
        ...([...value].length > 50 ? [`${property} must NOT have more than 50 characters`] : []),
        ...(ONLY_EMOJI.test(value) ? [`${property} must contain more than native emoji`] : [])
    ];
};

const validateDescription = (value: unknown): string[] => {
    if (typeof value !== "string") {
        return ["description must be string"];
    }
    return [
        ...([...value].length > 100 ? ["description must NOT have more than 100 characters"] : []),
        ...(FOUR_BYTE_UNICODE.test(value) ? ["description must NOT have 4-byte Unicode characters"] : [])
    ];
};

const validateLabel = (label: unknown): string[] => {
    if (typeof label !== "object" || label === null || Array.isArray(label)) {
        return ["must be object"];
    }
    const { name, color, description, aliases, delete: deleted } = label as Record<string, unknown>;
    const errors = name === undefined ? ["must have required property 'name'"] : validateName("name", name);
    if (color !== undefined && !(typeof color === "string" && COLOR.test(color))) {
        errors.push("color must be 6 hex digits without #");
    }
    if (description !== undefined) {
        errors.push(...validateDescription(description));
    }
    if (deleted !== undefined && typeof deleted !== "boolean") {
        errors.push("delete must be boolean");
    }
    if (Array.isArray(aliases)) {
        errors.push(...aliases.flatMap((alias, index) => validateName(`aliases/${index}`, alias)));
    } else if (aliases !== undefined) {
        errors.push("aliases must be array");
    }
    for (const key of Object.keys(label)) {
        if (!KNOWN_PROPERTIES.includes(key)) {
            errors.push(`must NOT have additional property '${key}'`);
        }
    }
    return errors;
};

export function assertValidLabels(labels: unknown): asserts labels is LabelInfo[] {
    if (!Array.isArray(labels)) {
        throw new Error("Labels must be an array");
    }
    const messages = labels.flatMap((label) => {
        const errors = validateLabel(label);
        return errors.length > 0
            ? [[`Invalid label:`, `  ${JSON.stringify(label)}`, ...errors.map((error) => `  - ${error}`)].join("\n")]
            : [];
    });
    if (messages.length > 0) {
        throw new Error(messages.join("\n\n"));
    }
}
