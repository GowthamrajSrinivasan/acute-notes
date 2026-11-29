/**
 * #20 Phase B against a real model (`.ai/docs/update-engine/merge-duplicates-proposal-2026-11-29.md` §4 gate 3): duplicates on
 * "Merge into existing notes". Run (the decision model the pair measurement used):
 *
 *   ACUTE_AI_DECISION_MODEL=google/gemini-2.5-flash npm run test:e2e:ai -- --yes --provider=aicredits --trace off --output <dir> e2e/ai/mergeDuplicates.spec.ts
 *
 * Notes outlined by the model (production's notes: distil unticked), then two merges, each with a rewording of something the notes
 * already say and one new statement:
 * - B2: the rewording is filed under ANOTHER topic than the one that says it ("AI access" for a "Storage" statement);
 * - B1: the rewording is filed under the topic that says it (the model's "repeats" is kept, and honoured on the append path).
 * Each time, only the new statement may reach the notes. The model's calls, the notices and the notes' text are logged.
 */
import { expect, test, type Page, type Request } from "@playwright/test";
import { aiTaskOf, openApp, recordAIRequests } from "../helpers";
import { connectAI } from "../aiProvider";
import { reviewBar, visualizeDialog } from "../aiReview";

const AI_TIMEOUT = 360_000;

const NOTES = [
  "# Platform notes",
  "",
  "## Storage",
  "",
  "Every workspace is stored in IndexedDB on the user's device. Images and attachments are kept as blobs next to the documents that use them, and nothing is synced in the first version.",
  "",
  "## AI access",
  "",
  "Users bring their own AI: a Copilot subscription or their own API key. Every request goes through a local AI host with its built-in tools disabled, so the model can't touch files.",
  "",
].join("\n");

type Dev = {
  api: { getSceneElements(): { id: string; isDeleted?: boolean; customData?: { acute?: { documentId?: string } } }[] };
  reconciliation(id: string): Promise<{ link: { contentSourceId: string } | null } | null>;
  contentSource(id: string): Promise<{ source: { tier: string; latestVersion: number }; version: { text: string } } | null>;
};
const source = (p: Page) =>
  p.evaluate(async () => {
    const d = (window as unknown as { __acuteDev: Dev }).__acuteDev;
    for (const el of d.api.getSceneElements()) {
      if (el.isDeleted || !el.customData?.acute?.documentId) continue;
      const link = (await d.reconciliation(el.id))?.link;
      if (link) return link.contentSourceId;
    }
    return null;
  });
const notesOf = (p: Page, id: string) => p.evaluate(async (i) => (await (window as unknown as { __acuteDev: Dev }).__acuteDev.contentSource(i)) ?? null, id);
const count = (text: string, needle: string) => text.split(needle).length - 1;

async function openVisualize(p: Page, text: string) {
  await p.getByRole("button", { name: "More", exact: true }).click();
  await p.getByRole("menuitem", { name: "Visualize content…" }).click();
  await visualizeDialog(p).getByRole("textbox").first().fill(text);
}

/** Merges `text`, accepts the review (if any), and returns the notices shown and the notes' text after. */
async function merge(p: Page, requests: Request[], sourceId: string, text: string, label: string) {
  requests.length = 0;
  await openVisualize(p, text);
  await expect(visualizeDialog(p).getByRole("radio", { name: /Merge into existing notes/ })).toBeChecked();
  await visualizeDialog(p).getByRole("button", { name: "Merge", exact: true }).click();
  const already = p.getByText("Everything in this content is already in your notes.");
  await expect(reviewBar(p).or(already).first()).toBeVisible({ timeout: AI_TIMEOUT });
  const toast = await p.locator(".excalidraw .Toast").innerText().catch(() => "");
  console.log(`[dup-live] ${label} — model calls: ${requests.filter((r) => r.method() === "POST").map(aiTaskOf).filter(Boolean).join(", ")}`);
  console.log(`[dup-live] ${label} — notice: ${toast.replace(/\s+/g, " ")}`);
  for (const r of requests.filter((q) => q.method() === "POST" && (aiTaskOf(q) === "find_repeats" || aiTaskOf(q) === "match_statements"))) {
    console.log(`[dup-live] ${label} — ${aiTaskOf(r)} reply: ${((await (await r.response())?.text().catch(() => "")) ?? "").slice(0, 700)}`);
  }
  if (await reviewBar(p).isVisible()) {
    await reviewBar(p).getByRole("button", { name: "Review", exact: true }).click();
    console.log(`[dup-live] ${label} — review: ${(await reviewBar(p).innerText()).replace(/\s+/g, " ")}`);
    await p.screenshot({ path: test.info().outputPath(`${label}-review.png`) });
    await reviewBar(p).getByRole("button", { name: /^Accept all/ }).click();
    await expect(reviewBar(p)).toBeHidden();
  }
  const after = (await notesOf(p, sourceId))!.version.text;
  console.log(`[dup-live] ${label} — notes after: ${after.replace(/\s+/g, " ")}`);
  return { toast, after, tasks: requests.filter((r) => r.method() === "POST").map(aiTaskOf).filter(Boolean) as string[] };
}

test("merging rewordings of what the notes already say files only what is new", async ({ page }) => {
  test.setTimeout(1_500_000);
  const requests: Request[] = recordAIRequests(page);
  await openApp(page);
  await connectAI(page);

  await openVisualize(page, NOTES);
  const distil = visualizeDialog(page).getByRole("checkbox", { name: /Distil into key ideas/ });
  if ((await distil.count()) && (await distil.isChecked())) await distil.uncheck();
  await visualizeDialog(page).getByRole("button", { name: "Visualize", exact: true }).click();
  await expect(reviewBar(page)).toBeVisible({ timeout: AI_TIMEOUT });
  await reviewBar(page).getByRole("button", { name: /^Accept all/ }).click();
  await expect(reviewBar(page)).toBeHidden();
  const sourceId = (await source(page))!;
  expect((await notesOf(page, sourceId))!.source.tier, "the notes went through the model").toBe("ai");

  await test.step("B2: a rewording of a Storage statement, filed under AI access, is left out", async () => {
    const r = await merge(page, requests, sourceId, "## AI access\n\nEach workspace lives in IndexedDB on the user's own device. Requests are signed with the user's key.\n", "B2");
    expect(r.after, "the new statement is filed").toContain("Requests are signed with the user's key.");
    expect(count(r.after, "IndexedDB"), "the rewording isn't filed a second time").toBe(1);
    expect.soft(r.tasks, "the cross-topic check asked the model").toContain("find_repeats");
    expect.soft(r.toast).toMatch(/already say under another topic|already in your notes/);
  });

  await test.step("B1: a rewording filed under the topic that says it is left out", async () => {
    const r = await merge(page, requests, sourceId, "## Storage\n\nImages and attachments are saved as blobs beside the documents that use them. Thumbnails are generated on upload.\n", "B1");
    expect(r.after, "the new statement is filed").toContain("Thumbnails are generated on upload.");
    expect(count(r.after, "blobs"), "the rewording isn't filed beside the statement it repeats").toBe(1);
    expect(r.after, "the notes' own wording is kept, not replaced by the rewording").toContain("Images and attachments are kept as blobs next to the documents that use them");
  });
});
