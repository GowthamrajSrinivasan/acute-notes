/**
 * #20 Phase C in the real app (`.ai/docs/update-engine/placement-relate-proposal-2026-11-29.md` §3 gate 3): "Ask AI to decide" in
 * "Where should this go?" — the closest cards go to `relate_placement`, whose card and edit are preselected, never applied until
 * the user proposes. Runs on either path, the same step (§19.13): with semantic placement on (both switches, the MiniLM-L6 weights
 * cached) the descent's top cards; on the web default (no local model) the router's. Needs a dev server at the config's baseURL
 * and a real AI connection:
 *
 *   ACUTE_AI_DECISION_MODEL=google/gemini-2.5-flash npm run test:e2e:ai -- --yes --provider=aicredits -c <config> --trace off --output <dir> e2e/ai/relatePlacement.spec.ts
 *
 * A changed table value must update that cell only (hard). A reworded sentence the notes already hold should add nothing (soft:
 * the model's judgement; the descent alone never recognises a duplicate, 0/7 on 5f dev).
 */
import { expect, test, type Page, type Request } from "@playwright/test";
import { aiTaskOf, openApp, recordAIRequests } from "../helpers";
import { connectAI } from "../aiProvider";

const NOTES = [
  "# Platform",
  "",
  "## Security",
  "",
  "API keys are rotated every thirty days by the platform team.",
  "",
  "## Release checklist",
  "",
  "- Back up the production database",
  "- Rotate the application logs",
  "",
  "## Timeouts",
  "",
  "| Service | Timeout |",
  "| --- | --- |",
  "| Gateway | 10 s |",
  "| Worker | 30 s |",
  "",
].join("\n");

const visualizeDialog = (p: Page) => p.getByRole("dialog", { name: "Visualize" });
const placeDialog = (p: Page) => p.getByRole("dialog", { name: "Where should this go?" });
const reviewBar = (p: Page) => p.getByRole("region", { name: "AI changes to review" });

type Dev = { api: { getSceneElements(): { id: string; isDeleted?: boolean; customData?: { acute?: { documentId?: string } } }[] }; store: { get(id: string): { snapshot: unknown } | null } };
const canvasText = (p: Page) =>
  p.evaluate(() => {
    const dev = (window as unknown as { __acuteDev: Dev }).__acuteDev;
    return dev.api.getSceneElements().map((el) => JSON.stringify(dev.store.get(el.customData?.acute?.documentId ?? "")?.snapshot ?? "")).join("\n");
  });
const cardCount = (p: Page) =>
  p.evaluate(() => (window as unknown as { __acuteDev: Dev }).__acuteDev.api.getSceneElements().filter((el) => !el.isDeleted && el.customData?.acute?.documentId).length);

/** Opens "Where should this go?", finds a place, then asks the AI; returns the dialog's text after the AI answered. */
async function placeWithAI(p: Page, requests: Request[], text: string, label: string): Promise<string> {
  await p.getByRole("button", { name: "More", exact: true }).click();
  await p.getByRole("menuitem", { name: "Place text in notes…" }).click();
  await placeDialog(p).getByRole("textbox", { name: "Content to place" }).fill(text);
  await placeDialog(p).getByRole("button", { name: "Find a place" }).click();
  await expect(placeDialog(p).getByRole("status")).toBeVisible({ timeout: 60_000 });
  console.log(`[place-live] ${label} — descent: ${((await placeDialog(p).textContent()) ?? "").replace(/\s+/g, " ")}`);
  requests.length = 0;
  await placeDialog(p).getByRole("button", { name: "Ask AI to decide" }).click();
  await expect(placeDialog(p).getByRole("button", { name: "Asking AI…" })).toBeHidden({ timeout: 120_000 });
  const tasks = requests.filter((r) => r.method() === "POST").map(aiTaskOf).filter(Boolean);
  console.log(`[place-live] ${label} — model calls: ${tasks.join(", ")}`);
  for (const r of requests.filter((q) => q.method() === "POST" && aiTaskOf(q) === "relate_placement")) {
    console.log(`[place-live] ${label} — relate_placement reply: ${((await (await r.response())?.text().catch(() => "")) ?? "").slice(0, 500)}`);
  }
  expect(tasks, "the AI step was asked").toContain("relate_placement");
  const after = ((await placeDialog(p).textContent()) ?? "").replace(/\s+/g, " ");
  console.log(`[place-live] ${label} — after AI: ${after}`);
  await p.screenshot({ path: test.info().outputPath(`${label}-dialog.png`) });
  return after;
}

/** Proposes what is picked and accepts the review, if any; returns the review's text (or the toast when nothing is proposed). */
async function propose(p: Page): Promise<string> {
  await placeDialog(p).getByRole("button", { name: "Propose" }).click();
  const toast = p.locator(".excalidraw .Toast");
  await expect(reviewBar(p).or(toast).first()).toBeVisible({ timeout: 30_000 });
  if (await reviewBar(p).isVisible()) {
    await reviewBar(p).getByRole("button", { name: "Review", exact: true }).click();
    const described = ((await reviewBar(p).textContent()) ?? "").replace(/\s+/g, " ");
    await reviewBar(p).getByRole("button", { name: "Accept all" }).click();
    await expect(reviewBar(p)).toBeHidden();
    return described;
  }
  return ((await toast.innerText()) ?? "").replace(/\s+/g, " ");
}

test.describe.configure({ mode: "serial" });
let page: Page;
let requests: Request[];
let cards = 0;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  requests = recordAIRequests(page);
  await openApp(page);
  await connectAI(page);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Visualize content…" }).click();
  await visualizeDialog(page).getByRole("textbox").first().fill(NOTES);
  await visualizeDialog(page).getByRole("button", { name: "Visualize", exact: true }).click();
  const local = page.getByRole("button", { name: "Use local structure instead" });
  await expect(page.getByRole("region", { name: "AI changes to review" }).or(local)).toBeVisible({ timeout: 300_000 });
  if (await local.isVisible()) await local.click();
  await reviewBar(page).getByRole("button", { name: "Accept all" }).click();
  await expect(reviewBar(page)).toBeHidden();
  cards = await cardCount(page);
});
test.afterAll(async () => {
  await page?.context().close();
});

test("Ask AI to decide: a changed table value updates that cell only, no new card", async () => {
  test.setTimeout(600_000);
  await placeWithAI(page, requests, "The Worker timeout is now 60 s.", "cell");
  const described = await propose(page);
  console.log(`[place-live] cell — review: ${described}`);
  await expect.poll(() => canvasText(page)).toContain("60 s");
  const text = await canvasText(page);
  expect(text).not.toContain("30 s");
  expect(text).toContain("10 s");
  expect(await cardCount(page)).toBe(cards);
});

test("Ask AI to decide: a rewording of what a card says adds nothing", async () => {
  test.setTimeout(600_000);
  const before = await canvasText(page);
  const after = await placeWithAI(page, requests, "Every month the platform team rotates the API keys.", "duplicate");
  expect.soft(after, "the AI's pick is the card that already says it").toMatch(/API keys are rotated/);
  const result = await propose(page);
  console.log(`[place-live] duplicate — result: ${result}`);
  expect.soft(result, "nothing is added").toMatch(/already say|Nothing to add|No change/i);
  expect.soft(await cardCount(page)).toBe(cards);
  expect.soft(await canvasText(page)).toBe(before);
});
