/**
 * #20 Phase B (merge duplicates, `.ai/docs/update-engine/merge-duplicates-proposal-2026-11-29.md`): a statement the model judged
 * a repeat of its topic ("repeats", in other words) is left out of a merge on the append path too. Before, only a part that also
 * revised or added to a statement was edited in place and honoured "repeats"; a part with only repeats and new statements was
 * appended, and only the word-for-word filter (`repeatOf`, ≥ 0.85 of the words) kept its repeats out — so a reworded repeat went in.
 * No network: the model's answers are scripted.
 */
import { describe, expect, it, vi } from "vitest";
import { registerRevisionTasks } from "@/ai/history/revisions";
import { registerMergeTasks } from "@/ai/merge/assign";
import { AIProviderManager } from "@/ai/providerManager";
import { createMockProvider } from "@/ai/providers/mock/mockProvider";
import { createAIRuntime, type AIRuntime } from "@/ai/runtime";
import { createTaskRegistry } from "@/ai/tasks";
import type { AIRequest, AIResponse } from "@/ai/types";
import { registerVisualizeTasks } from "@/ai/visualize/tasks";
import { accepted, context, firstRun, modelReply, parse, response, runtimeWith } from "@/testUtils/reconcileHarness";
import { mergeIntoSource } from "./merge";
import { candidatesFor, findCrossTopicRepeats, registerFindRepeatsTask, repeatsOf, type FindRepeatsInput } from "./crossTopicRepeats";
import { guarded, namesHeld } from "./statementMatch";

const NOTES = `# Platform notes

## Storage

Every workspace is stored in IndexedDB on the user's device. Images and attachments are kept as blobs next to the documents that use them, and nothing is synced in the first version.

## AI access

Users bring their own AI: a Copilot subscription or their own API key. Every request goes through a local AI host with its built-in tools disabled.
`;

/** Under Storage: one statement the notes already make in other words (4 of its 5 words: not a word-for-word repeat), one new. */
const REWORDED = "Each workspace lives in IndexedDB on the user's own device.";
const NEW = "Exports are zipped before download.";
const INCOMING = `## Storage\n\n${REWORDED} ${NEW}\n`;

/** The model: as the harness's, but `match_statements` answers by wording — a statement about IndexedDB repeats the notes' one. */
function model(req: AIRequest): AIResponse {
  if (req.task !== "match_statements") return modelReply(req);
  const notes = [...req.prompt.matchAll(/^ {2}\[(i\d+\.t\.s\d+)\] (.*)$/gm)].map((m) => ({ id: m[1]!, text: m[2]! }));
  const part = [...req.prompt.matchAll(/^ {2}\[(i\d+\.n\.s\d+)\] (.*)$/gm)].map((m) => ({ id: m[1]!, text: m[2]! }));
  const matches = part.map((s) => {
    const target = /IndexedDB/.test(s.text) ? notes.find((n) => /IndexedDB/.test(n.text)) : undefined;
    return target ? { statement: s.id, target: target.id, action: "repeats" } : { statement: s.id, target: "none", action: "new" };
  });
  return response(JSON.stringify({ matches }));
}

describe("#20 Phase B — which 'repeats' the guard trusts", () => {
  // The model said "repeats" for every pair. A rewording keeps it; a real change (a new name, a negation, a new number) doesn't.
  const REWORDINGS: [string, string][] = [
    ["Every workspace is stored in IndexedDB on the user's device.", "Each workspace lives in IndexedDB on the user's own device."],
    ["Access tokens are rotated every night at 1 a.m.", "Every night at 1 a.m. the access tokens are rotated."],
    ["Write tools are disabled by default.", "By default, write tools are turned off."],
    ["Users bring their own AI: a Copilot subscription or their own API key.", "People connect the Copilot plan or the API key they already have."],
    ["The server logs every tool call to the audit log.", "Tool calls are recorded in the audit log."],
  ];
  const CHANGES: [string, string][] = [
    ["Every workspace is stored in IndexedDB on the user's device.", "Every workspace is stored in Firestore on our servers."],
    ["Write tools are disabled by default.", "Write tools are enabled by default."],
    ["Access tokens are rotated every night at 1 a.m.", "Access tokens are rotated once a week on Sunday."],
    ["The conference is held in Berlin.", "The conference is held in Munich."],
    ["Exports include AI provenance.", "Exports leave out AI provenance."],
    ["The cache keeps at most 500 entries per tenant.", "The cache keeps at most 800 entries per tenant."],
    ["Builds run on Node 20.", "Builds run on Node 22."],
  ];
  it("a rewording stays a repeat; a change is never trusted as one", () => {
    for (const [target, statement] of REWORDINGS) expect(guarded({ statement, action: "repeats", target }).action, statement).toBe("repeats");
    for (const [target, statement] of CHANGES) expect(guarded({ statement, action: "repeats", target }).action, statement).not.toBe("repeats");
  });
  it("names held: names and identifiers must all be in the older statement; a sentence's first word isn't a name", () => {
    expect(namesHeld("Stored in IndexedDB.", "Each workspace lives in IndexedDB.")).toBe(true);
    expect(namesHeld("Stored in IndexedDB.", "Stored in Firestore.")).toBe(false);
    expect(namesHeld("Runs on node_v20.", "It runs on node_v22.")).toBe(false);
  });
});

describe("#20 Phase B — a reworded repeat is left out on the append path", () => {
  it("only the new statement is filed; the reworded repeat isn't, and the review says one was left out", async () => {
    const { runtime, spy } = runtimeWith(model);
    const a = accepted(await firstRun(NOTES, runtime));
    expect(a.source.tier).toBe("ai");
    spy.mockClear();
    const r = await mergeIntoSource({ ...a, text: INCOMING, operationId: "op_m", title: "Merge into existing notes", context }, runtime, { parseMarkdown: parse });
    expect(spy.mock.calls.map((c) => (c[0] as AIRequest).task)).toContain("match_statements");
    const text = r.changeSet!.contentSource!.text;
    expect(text).toContain(NEW);
    expect(text).not.toContain(REWORDED);
    expect(text.match(/IndexedDB/g)).toHaveLength(1);
    expect(r.report.repeated).toBe(1);
    expect(r.notices.some((n) => n.includes("1 already in your notes left out"))).toBe(true);
  }, 30_000);

  it("a part whose every statement repeats the notes adds nothing at all", async () => {
    const { runtime } = runtimeWith(model);
    const a = accepted(await firstRun(NOTES, runtime));
    const r = await mergeIntoSource({ ...a, text: `## Storage\n\n${REWORDED}\n`, operationId: "op_m", title: "Merge into existing notes", context }, runtime, { parseMarkdown: parse });
    const text = r.changeSet?.contentSource?.text ?? a.previous.text;
    expect(text).not.toContain(REWORDED);
    // The whole passage is already in the notes (in other words): left out as a passage, and the review says nothing changed.
    expect(r.report.skippedBlocks).toBe(1);
    expect(r.changeSet).toBeNull();
    expect(r.notices).toContain("Everything in this content is already in your notes.");
  }, 30_000);
});

// ── B2: a reworded repeat filed under another topic ─────────────────────────────────────────────────────────────────

function runtimeFor(respond: (req: AIRequest) => AIResponse) {
  const manager = new AIProviderManager();
  const registry = createTaskRegistry();
  registerVisualizeTasks(registry);
  registerMergeTasks(registry);
  registerRevisionTasks(registry);
  registerFindRepeatsTask(registry);
  const spy = vi.fn(respond);
  manager.registerProvider(createMockProvider({ id: "mock", respond: spy }));
  manager.setPrimary("mock");
  return { runtime: createAIRuntime({ manager, registry }), calls: (task: string) => spy.mock.calls.map((c) => c[0] as AIRequest).filter((r) => r.task === task) };
}

/** `find_repeats` answered by wording: a statement about IndexedDB repeats the notes' IndexedDB statement; anything else, none. */
function withFindRepeats(req: AIRequest): AIResponse {
  if (req.task !== "find_repeats") return model(req);
  const blocks = req.prompt.split(/\n\n(?=n\d+\n)/).filter((b) => /^n\d+\n/.test(b));
  const repeats = blocks.map((b) => {
    const id = b.match(/^(n\d+)/)![1]!;
    const isNew = b.match(/ {2}New: (.*)/)![1]!;
    const hit = [...b.matchAll(/^ {2}(c\d+): (.*)$/gm)].find((m) => /IndexedDB/.test(m[2]!) && /IndexedDB/.test(isNew));
    return { id, repeats: hit ? hit[1] : "none" };
  });
  return response(JSON.stringify({ repeats }));
}

/** Filed under "AI access": a rewording of what "Storage" says, and one new statement. */
const ACROSS = "Each workspace lives in IndexedDB on the user's own device.";
const ACROSS_NEW = "Requests are signed with the user's key.";
const ACROSS_INCOMING = `## AI access\n\n${ACROSS} ${ACROSS_NEW}\n`;

describe("#20 Phase B2 — candidates and answers", () => {
  it("candidates: statements under other topics sharing at least a third of the words, best first, at most 3", () => {
    const others = ["Every workspace is stored in IndexedDB on the user's device.", "Images are kept as blobs.", "Workspaces are listed on the home page.", "Each workspace has an owner."];
    expect(candidatesFor(ACROSS, others)).toEqual(["Every workspace is stored in IndexedDB on the user's device."]);
    expect(candidatesFor("The office has a kitchen.", others)).toEqual([]);
  });

  it("reads the answer per known id; an unknown candidate is none", () => {
    const input: FindRepeatsInput = { items: [{ id: "n1", statement: "a", candidates: [{ id: "c1", text: "x" }] }, { id: "n2", statement: "b", candidates: [{ id: "c1", text: "y" }] }] };
    expect([...repeatsOf({ repeats: [{ id: "n1", repeats: "c1" }, { id: "n2", repeats: "c9" }, { id: "n7", repeats: "c1" }] }, input)]).toEqual([
      ["n1", "x"],
      ["n2", null],
    ]);
  });

  it("the guard: a 'repeat' that would lose a number is filed anyway; a failure files everything", async () => {
    const checks = [
      { key: "p", statement: ACROSS, candidates: ["Every workspace is stored in IndexedDB on the user's device."] },
      { key: "p", statement: "Each workspace lives in IndexedDB, with 5 GB of space.", candidates: ["Every workspace is stored in IndexedDB on the user's device."] },
    ];
    const { runtime } = runtimeFor(withFindRepeats);
    const out = await findCrossTopicRepeats(runtime, checks);
    expect(out.repeats.get("p")?.map((r) => r.statement)).toEqual([ACROSS]);
    expect(out.checked).toBe(2);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = runtimeFor((req) => {
      if (req.task === "find_repeats") throw new Error("503");
      return model(req);
    });
    expect(await findCrossTopicRepeats(failing.runtime, checks)).toMatchObject({ failed: true, checked: 0 });
    expect((await findCrossTopicRepeats({ run: () => new Promise(() => undefined) } as unknown as AIRuntime, checks, { budgetMs: 20 })).failed).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("#20 Phase B2 — through the merge", () => {
  it("a rewording of another topic's statement is left out, the new statement filed, and the review says why", async () => {
    const { runtime, calls } = runtimeFor(withFindRepeats);
    const a = accepted(await firstRun(NOTES, runtime));
    const r = await mergeIntoSource({ ...a, text: ACROSS_INCOMING, operationId: "op_m", title: "Merge into existing notes", context }, runtime, { parseMarkdown: parse });
    const text = r.changeSet!.contentSource!.text;
    expect(text).toContain(ACROSS_NEW);
    expect(text).not.toContain(ACROSS);
    expect(text.match(/IndexedDB/g)).toHaveLength(1);
    expect(calls("find_repeats")).toHaveLength(1);
    expect(r.notices).toContain("AI found 1 new statement your notes already say under another topic, so it was left out.");
  }, 30_000);

  it("no candidate under another topic, or notes made without AI: no call", async () => {
    const { runtime, calls } = runtimeFor(withFindRepeats);
    const a = accepted(await firstRun(NOTES, runtime));
    await mergeIntoSource({ ...a, text: "## AI access\n\nRequests are signed with the user's key.\n", operationId: "op_m", title: "Merge", context }, runtime, { parseMarkdown: parse });
    expect(calls("find_repeats")).toHaveLength(0);

    const local = runtimeFor(withFindRepeats);
    const l = accepted(await firstRun("# Notes\n\n## Storage\n\nEvery workspace is stored in IndexedDB on the user's device.\n\n## Access\n\nUsers bring their own key.\n", local.runtime));
    expect(l.source.tier).toBe("local");
    await mergeIntoSource({ ...l, text: "## Access\n\nEach workspace lives in IndexedDB on the user's own device.\n", operationId: "op_m", title: "Merge", context }, local.runtime, { parseMarkdown: parse });
    expect(local.calls("find_repeats")).toHaveLength(0);
  }, 30_000);
});
