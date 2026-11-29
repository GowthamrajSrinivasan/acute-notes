/**
 * U8 in the real app, no AI cost (intelligent-update-engine-plan §19.8): the browser's calls to the AI host are answered here and
 * a fake key is typed into Connect, so notes are outlined "by the model" with a takeaway under each section's title. An update
 * that changes a fact the takeaway states ("five" → "three", the takeaway says "5 retries") shows the section's new takeaway in
 * the review; accepted, the line under the title and the zoomed-out overview both say it. The other section's takeaway, which
 * the update doesn't touch, stays as it was.
 */
import { expect, test, type Page, type Route } from "@playwright/test";
import { action, openAISettings, openApp, openAskAI } from "../helpers";

/** Enough prose (≥ 200 characters to analyse) that "Auto" sends it to the model. */
const NOTES = [
  "## Limits",
  "",
  "The gateway protects the payment providers from bursts of traffic. Retries happen five times. Timeouts last ten seconds, after which the caller is told the request failed.",
  "",
  "## Owners",
  "",
  "The payments team owns the gateway and is on call for it during business hours.",
  "",
].join("\n");

const OLD = "Gateway enforces limits: 5 retries, 10-second timeout.";
const NEW = "Gateway enforces limits: 3 retries, 10-second timeout.";
const OWNERS = "Payments own the gateway by day.";

const visualizeDialog = (p: Page) => p.getByRole("dialog", { name: "Visualize" });
const updateDialog = (p: Page) => p.getByRole("dialog", { name: "Update from new content" });
const reviewBar = (p: Page) => p.getByRole("region", { name: "AI changes to review" });

/** Answers the AI host: an outline of the two sections, and each section's plan with a takeaway that reads its text. */
async function answerLocally(page: Page): Promise<string[]> {
  const tasks: string[] = [];
  await page.route("**/api/ai/**", async (route: Route) => {
    const path = new URL(route.request().url()).pathname;
    if (!path.endsWith("/run")) return route.fulfill({ status: 200, json: [] });
    const body = route.request().postDataJSON() as { request?: { task?: string; prompt?: string } };
    const task = body.request?.task ?? "";
    tasks.push(task);
    const prompt = body.request?.prompt ?? "";
    let text: string;
    if (task === "outline_document") text = JSON.stringify({ sections: [{ id: "s1", label: "Limits", kind: "notes", parts: ["u1"] }, { id: "s2", label: "Owners", kind: "notes", parts: ["u2"] }] });
    else if (task === "find_revisions") text = JSON.stringify({ revisions: [] });
    else if (task === "generate_visual_plan") {
      const limits = /Retries happen/.test(prompt);
      const said = limits ? (/Retries happen three times/.test(prompt) ? "Retries happen three times." : "Retries happen five times.") : "The payments team owns the gateway and is on call for it during business hours.";
      const takeaway = limits ? (/Retries happen three times/.test(prompt) ? NEW : OLD) : OWNERS;
      text = JSON.stringify({ version: 1, template: "sectioned", nodes: [{ id: "n1", type: "text", content: { markdown: said } }], relationships: [], metadata: { takeaway } });
    } else text = "{}";
    return route.fulfill({ status: 200, json: { text, model: "test-model", finishReason: "stop", usage: { provider: "openai", model: "test-model" } } });
  });
  return tasks;
}

async function connectFakeKey(page: Page) {
  const settings = await openAISettings(page);
  const row = settings.locator(".acute-ai-row").filter({ has: page.locator(".acute-ai-row__title", { hasText: /^OpenAI$/ }) });
  await row.getByRole("button", { name: "Connect key" }).click();
  const connect = page.getByRole("dialog", { name: "Connect OpenAI" });
  await connect.locator("#acute-connect-key").fill("sk-test-not-a-real-key");
  await connect.locator("#acute-connect-model").fill("test-model");
  await connect.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(connect).toBeHidden();
  await settings.getByRole("button", { name: "Close" }).click();
}

type El = { id: string; type: string; isDeleted?: boolean; customData?: { acute?: { documentId?: string }; acuteOverview?: { title?: string; takeaway?: string } } };
type Dev = { api: { getSceneElements(): El[]; updateScene(s: object): void }; store: { get(id: string): { snapshot: unknown } | null } };

/** The live blocks whose document mentions `needle`. */
const blocksSaying = (p: Page, needle: string) =>
  p.evaluate((n) => {
    const dev = (window as unknown as { __acuteDev: Dev }).__acuteDev;
    return dev.api.getSceneElements().flatMap((el) => {
      const id = el.customData?.acute?.documentId;
      return !el.isDeleted && id && JSON.stringify(dev.store.get(id)?.snapshot ?? "").includes(n) ? [el.id] : [];
    });
  }, needle);
/** Every section frame's zoomed-out overview. */
const overviews = (p: Page) =>
  p.evaluate(() => (window as unknown as { __acuteDev: Dev }).__acuteDev.api.getSceneElements().flatMap((el) => (el.type === "frame" && !el.isDeleted && el.customData?.acuteOverview ? [el.customData.acuteOverview] : [])));

test("an update that changes a fact the section's takeaway states gives the section its new takeaway, under its title and zoomed out", async ({ page }, info) => {
  const tasks = await answerLocally(page);
  await openApp(page);
  await connectFakeKey(page);

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Visualize content…" }).click();
  await visualizeDialog(page).getByRole("textbox").first().fill(NOTES);
  await visualizeDialog(page).getByRole("button", { name: "Visualize", exact: true }).click();
  await expect(reviewBar(page)).toBeVisible({ timeout: 30_000 });
  expect(tasks, "the notes were outlined by the (answered) model").toContain("outline_document");
  await reviewBar(page).getByRole("button", { name: "Accept all" }).click();
  await expect(reviewBar(page)).toBeHidden();
  await expect.poll(() => blocksSaying(page, OLD)).toHaveLength(1);
  const line = (await blocksSaying(page, OLD))[0]!;
  expect(await overviews(page)).toEqual(expect.arrayContaining([{ title: "Limits", takeaway: OLD }, { title: "Owners", takeaway: OWNERS }]));

  // Update: five → three. The Limits section is regenerated; its takeaway said "5 retries".
  const surface = await openAskAI(page, (await blocksSaying(page, "Retries happen five times."))[0]!);
  await (await action(surface, "Update from new content")).click();
  await updateDialog(page).getByRole("textbox").fill(NOTES.replace("five times", "three times"));
  await updateDialog(page).getByRole("button", { name: "Update", exact: true }).click();
  const bar = reviewBar(page);
  await expect(bar).toBeVisible({ timeout: 30_000 });
  await bar.getByRole("button", { name: "Review", exact: true }).click();
  await expect(bar).toContainText(`Update: ${NEW}`);
  await expect(bar).toContainText(`Section “Limits”, zoomed out: now reads “${NEW}”`);
  await expect(bar).not.toContainText(OWNERS);
  await page.screenshot({ path: info.outputPath("takeaway-review.png") });
  console.log(`[u8-check] review: ${(await bar.innerText()).replace(/\s+/g, " ")}`);

  await bar.getByRole("button", { name: /^Accept all/ }).click();
  await expect(bar).toBeHidden();
  // The same line, now saying the new takeaway; the old one is nowhere; the other section's is as it was.
  await expect.poll(() => blocksSaying(page, NEW)).toEqual([line]);
  expect(await blocksSaying(page, OLD)).toEqual([]);
  expect(await overviews(page)).toEqual(expect.arrayContaining([{ title: "Limits", takeaway: NEW }, { title: "Owners", takeaway: OWNERS }]));

  // Zoomed out, the section reads as its new takeaway.
  await page.evaluate(() => (window as unknown as { __acuteDev: Dev }).__acuteDev.api.updateScene({ appState: { zoom: { value: 0.2 } } }));
  const cards = page.locator(".acute-overview__card");
  await expect(cards.filter({ hasText: "Limits" })).toContainText(NEW);
  await page.screenshot({ path: info.outputPath("takeaway-zoomed-out.png") });
});
