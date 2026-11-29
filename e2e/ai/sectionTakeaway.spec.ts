/**
 * U8 against a real model (intelligent-update-engine-plan §19.8): a section's takeaway — the model's one-line reading under the
 * section's title and over its frame zoomed out — follows the section when an update or a merge changes a fact it states. Run:
 *
 *   npm run test:e2e:ai -- --yes --provider=aicredits --trace off --output <dir> e2e/ai/sectionTakeaway.spec.ts
 *
 * The model writes the takeaway, so whether it gives the number of retries is its choice. Each step checks what U8 promises
 * either way. Always: the line under the title and the zoomed-out overview say the same takeaway, and a replaced one is shown
 * nowhere. A takeaway that gave the old number no longer does (hard). One that didn't is normally left as it was (soft: U8
 * replaces generously). Every review summary, the takeaways before and after, and the model calls are logged.
 */
import { expect, test, type Page, type Request } from "@playwright/test";
import { action, aiTaskOf, openApp, openAskAI, recordAIRequests } from "../helpers";
import { connectAI } from "../aiProvider";
import { reviewBar, updateDialog, visualizeDialog } from "../aiReview";

const AI_TIMEOUT = 360_000;

/** Enough prose that "Auto" sends it to the model (the U7 live run's notes: its takeaway said "5 retries"). */
const GATEWAY = [
  "# Gateway",
  "",
  "## Limits",
  "",
  "The gateway protects the payment providers from bursts of traffic. Retries happen five times. Timeouts last ten seconds, after which the request is reported to the caller as failed.",
  "",
  "## Owners",
  "",
  "The payments team owns the gateway and is on call for it during business hours. The platform team covers nights and weekends.",
  "",
].join("\n");

type Overview = { title?: string; takeaway?: string };
type Dev = {
  api: { getSceneElements(): { id: string; type: string; isDeleted?: boolean; customData?: { acute?: { documentId?: string }; acuteOverview?: Overview } }[] };
  store: { get(id: string): { snapshot: unknown } | null };
  reconciliation(id: string): Promise<{ link: { contentSourceId: string; stableNodeKey?: string } | null } | null>;
  contentSource(id: string): Promise<{ source: { tier: string; template: string; latestVersion: number }; version: { text: string } } | null>;
};

/** Every live block's plain text (whitespace collapsed), by element id. */
const blockTexts = (p: Page) =>
  p.evaluate(() => {
    const d = (window as unknown as { __acuteDev: Dev }).__acuteDev;
    const plain = (n: unknown): string => {
      if (typeof n === "string") return n;
      if (Array.isArray(n)) return n.map(plain).join("");
      if (n && typeof n === "object") {
        const o = n as Record<string, unknown>;
        return `${typeof o.text === "string" ? o.text : ""}${"content" in o ? plain(o.content) : ""}${"children" in o ? plain(o.children) : ""}`;
      }
      return "";
    };
    return d.api.getSceneElements().flatMap((el) => {
      const doc = el.customData?.acute?.documentId;
      return !el.isDeleted && doc ? [{ id: el.id, text: plain(d.store.get(doc)?.snapshot ?? "").replace(/\s+/g, " ").trim() }] : [];
    });
  });
/** Each section frame's zoomed-out overview. */
const overviews = (p: Page) =>
  p.evaluate(() =>
    (window as unknown as { __acuteDev: Dev }).__acuteDev.api.getSceneElements().flatMap((el) => (el.type === "frame" && !el.isDeleted && el.customData?.acuteOverview ? [{ frame: el.id, ...el.customData.acuteOverview }] : [])),
  );
/** The notes' content source and one of its blocks (to open Ask AI on). */
const sourceOf = (p: Page) =>
  p.evaluate(async () => {
    const d = (window as unknown as { __acuteDev: Dev }).__acuteDev;
    for (const el of d.api.getSceneElements()) {
      if (el.isDeleted || !el.customData?.acute?.documentId) continue;
      const link = (await d.reconciliation(el.id))?.link;
      if (link) return { sourceId: link.contentSourceId, element: el.id };
    }
    return null;
  });
const sourceInfo = (p: Page, id: string) => p.evaluate(async (i) => (await (window as unknown as { __acuteDev: Dev }).__acuteDev.contentSource(i)) ?? null, id);

/** The overview of the section about limits (its title, else its takeaway, mentions limits or retries). */
async function limits(p: Page) {
  const all = await overviews(p);
  return all.find((o) => /limit/i.test(o.title ?? "")) ?? all.find((o) => /retr|limit/i.test(o.takeaway ?? "")) ?? null;
}

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const NUMBER = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)";
const BEFORE_RETRIES = new RegExp(`\\b${NUMBER}\\s+(?:\\w+\\s+)?retr`, "i");
const AFTER_RETRIES = new RegExp(`retr\\w*\\s+(?:\\w+\\s+){0,3}?${NUMBER}\\b`, "i");

/** The number a takeaway gives for retries ("5 retries", "retries happen five times", "five retry attempts"), or null. */
function retriesNumber(text: string | undefined): number | null {
  if (!text) return null;
  const m = BEFORE_RETRIES.exec(text) ?? AFTER_RETRIES.exec(text);
  if (!m) return null;
  return /^\d+$/.test(m[1]!) ? Number(m[1]) : (NUMBER_WORDS[m[1]!.toLowerCase()] ?? null);
}

/** Runs `step` (which leaves a review open), accepts it, and checks U8 on the Limits section: retries went from `was` to `now`. */
async function check(p: Page, label: string, requests: Request[], was: number, now: number, step: () => Promise<void>) {
  const before = await limits(p);
  expect(before, `${label}: the Limits section has a zoomed-out overview`).toBeTruthy();
  const stale = retriesNumber(before!.takeaway) === was;
  console.log(`[u8-live] ${label} — takeaway before: “${before!.takeaway ?? "(none)"}”; gives ${was} retries: ${stale}`);
  requests.length = 0;
  await step();
  const bar = reviewBar(p);
  await expect(bar).toBeVisible({ timeout: AI_TIMEOUT });
  console.log(`[u8-live] ${label} — model calls: ${requests.filter((r) => r.method() === "POST").map(aiTaskOf).filter(Boolean).join(", ")}`);
  await bar.getByRole("button", { name: "Review", exact: true }).click();
  const summary = (await bar.innerText()).replace(/\s+/g, " ");
  console.log(`[u8-live] ${label} — review: ${summary}`);
  test.info().annotations.push({ type: `${label} review`, description: summary });
  await p.screenshot({ path: test.info().outputPath(`${label}-review.png`) });
  await bar.getByRole("button", { name: /^Accept all/ }).click();
  await expect(bar).toBeHidden();

  const after = (await overviews(p)).find((o) => o.frame === before!.frame);
  const texts = await blockTexts(p);
  console.log(`[u8-live] ${label} — takeaway after: “${after?.takeaway ?? "(none)"}”`);
  test.info().annotations.push({ type: `${label} takeaway`, description: `before: ${before!.takeaway ?? "(none)"} | after: ${after?.takeaway ?? "(none)"} | stale: ${stale}` });
  // Always: the line under the title and the zoomed-out overview say the same takeaway, and a replaced one is shown nowhere.
  expect(texts.filter((t) => t.text === after?.takeaway), `${label}: the line under the title shows the overview's takeaway`).toHaveLength(1);
  if (after?.takeaway !== before!.takeaway) expect(texts.filter((t) => t.text === before!.takeaway), `${label}: no block still shows the old takeaway`).toEqual([]);
  if (stale) {
    // U8: a takeaway that gave the old number of retries no longer does; the model's new reading gives the new one.
    expect(retriesNumber(after?.takeaway), `${label}: the takeaway no longer says ${was} retries`).not.toBe(was);
    expect.soft(retriesNumber(after?.takeaway), `${label}: it says ${now} (the model's reading)`).toBe(now);
  } else {
    // Normally left as it was (no churn); soft, because U8 also replaces one that shares another number or word the section dropped.
    expect.soft(after?.takeaway, `${label}: a takeaway that doesn't give the changed number is left as it was`).toBe(before!.takeaway);
  }
  await p.screenshot({ path: test.info().outputPath(`${label}-after.png`) });
  return { stale };
}

test("a section's takeaway follows an update and a merge that change a fact it states", async ({ page }) => {
  test.setTimeout(1_500_000);
  const requests: Request[] = recordAIRequests(page);
  await openApp(page);
  await connectAI(page);

  await test.step("the notes, outlined by the model", async () => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Visualize content…" }).click();
    await visualizeDialog(page).getByRole("textbox").first().fill(GATEWAY);
    await visualizeDialog(page).getByRole("button", { name: "Visualize", exact: true }).click();
    await expect(reviewBar(page)).toBeVisible({ timeout: AI_TIMEOUT });
    await reviewBar(page).getByRole("button", { name: /^Accept all/ }).click();
    await expect(reviewBar(page)).toBeHidden();
  });
  const src = (await sourceOf(page))!;
  const info = await sourceInfo(page, src.sourceId);
  console.log(`[u8-live] notes: ${JSON.stringify(info?.source)}; overviews: ${JSON.stringify(await overviews(page))}`);
  expect(info?.source.tier, "the notes went through the model").toBe("ai");

  const results: { stale: boolean }[] = [];
  await test.step("Update from new content: five → three", async () => {
    results.push(
      await check(page, "update", requests, 5, 3, async () => {
        const surface = await openAskAI(page, src.element);
        await (await action(surface, "Update from new content")).click();
        await updateDialog(page).getByRole("textbox").fill(GATEWAY.replace("five times", "three times"));
        await updateDialog(page).getByRole("button", { name: "Update", exact: true }).click();
      }),
    );
  });

  await test.step("Merge into existing notes: three → four", async () => {
    results.push(
      await check(page, "merge", requests, 3, 4, async () => {
        await page.getByRole("button", { name: "More", exact: true }).click();
        await page.getByRole("menuitem", { name: "Visualize content…" }).click();
        await visualizeDialog(page).getByRole("textbox").first().fill("# Gateway\n\n## Limits\n\nRetries happen four times.\n");
        await expect(visualizeDialog(page).getByRole("radio", { name: /Merge into existing notes/ })).toBeChecked();
        await visualizeDialog(page).getByRole("button", { name: "Merge", exact: true }).click();
      }),
    );
  });
  console.log(`[u8-live] stale takeaways exercised: ${results.filter((r) => r.stale).length} of ${results.length}`);
  console.log(`[u8-live] notes after: ${((await sourceInfo(page, src.sourceId))?.version.text ?? "").replace(/\s+/g, " ")}`);
});
