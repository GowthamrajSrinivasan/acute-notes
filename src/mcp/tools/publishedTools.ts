/**
 * What remote sessions are shown of each tool (ChatGPT connector compatibility, 2026-11-15): ChatGPT's connector
 * setup rejected our server ("Some app settings were rejected") after a `tools/list` whose schemas carried `$schema`
 * (every schema) and `propertyNames` (record-typed output fields). Strict JSON-Schema consumers refuse those keywords, so
 * the relay drops them from what a remote `tools/list` advertises (`bridge/relay.ts`).
 *
 * Publication only: nothing here touches validation. The tab's server still validates every call's arguments (and its
 * own structured output) with the tools' original zod schemas, so dropping `propertyNames` (a record's key type) from
 * the *advertised* schema loosens nothing that is enforced. Records stay typed by `additionalProperties`.
 *
 * Pure (no imports): loaded by the relay.
 */

/** The longest tool description we publish (a common client limit for a tool/function description; ChatGPT's connector enforces it). */
export const MAX_TOOL_DESCRIPTION = 1024;

/** Keywords dropped from every advertised schema, at any depth. */
const DROPPED_KEYWORDS = new Set(["$schema", "propertyNames"]);
/** Keywords whose value is one subschema. */
const SCHEMA_KEYWORDS = new Set(["additionalProperties", "items", "not", "if", "then", "else", "contains", "unevaluatedProperties", "unevaluatedItems", "additionalItems"]);
/** Keywords whose value is an array of subschemas. */
const SCHEMA_ARRAY_KEYWORDS = new Set(["anyOf", "oneOf", "allOf", "prefixItems", "items"]);
/** Keywords whose value maps names (data, kept as they are) to subschemas. */
const SCHEMA_MAP_KEYWORDS = new Set(["properties", "patternProperties", "$defs", "definitions", "dependentSchemas"]);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A copy of `schema` without `$schema` and `propertyNames` anywhere it is a keyword. Only schema positions are walked:
 * a property *named* `propertyNames`, or an `enum`/`const`/`default` value, is left alone. The input is not changed.
 */
export function publishedToolSchema<T>(schema: T): T {
  if (!isObject(schema)) return schema;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (DROPPED_KEYWORDS.has(key)) continue;
    if (SCHEMA_ARRAY_KEYWORDS.has(key) && Array.isArray(value)) out[key] = value.map((v) => publishedToolSchema(v));
    else if (SCHEMA_KEYWORDS.has(key)) out[key] = publishedToolSchema(value);
    else if (SCHEMA_MAP_KEYWORDS.has(key) && isObject(value)) out[key] = Object.fromEntries(Object.entries(value).map(([name, v]) => [name, publishedToolSchema(v)]));
    else out[key] = value;
  }
  return out as T;
}

/** A listed tool with its advertised schemas cleaned (`publishedToolSchema`); every other field is unchanged. */
export function publishedTool<T>(tool: T): T {
  if (!isObject(tool)) return tool;
  const out: Record<string, unknown> = { ...tool };
  if (isObject(tool.inputSchema)) out.inputSchema = publishedToolSchema(tool.inputSchema);
  if (isObject(tool.outputSchema)) out.outputSchema = publishedToolSchema(tool.outputSchema);
  return out as T;
}
