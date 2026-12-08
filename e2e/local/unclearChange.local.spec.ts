/**
 * #20's "unclear change" step and U9 in the real app, no AI cost (intelligent-update-engine-plan §19.13): the browser's calls to the
 * AI host are answered here and a fake key is typed into Connect. The model words the Limits card its own way ("The gateway
 * retries requests exactly five times."), so when the source changes "Retries happen five times." to "three times", the wording
 * rules can't place the change and the update escalates it. Then:
 * - the "unclear change" step (`relate_change`) proposes the smallest edit in the card's own words, kept as the user's decision:
 *   applied, the card says "exactly three times" with the rest of its wording as it was;
 * - U9: the user's own card "Our worker retries five times…" is offered the change. The source card's change escalated, so no
 *   clean change carries the fact: the offer can only come from the source's own text, before against after.
 */
import { expect, test, type Page, type Route } from "@playwright/test";
import { action, openAISettings, openApp, openAskAI, pasteText } from "../helpers";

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

/** The model's own wording of the Limits section, before and after the update (only the retries sentence differs). */
const CARD = (retries: string) => `Bursts are absorbed before they reach the payment providers. ${retries} Each request times out after ten seconds.`;
const BEFORE = CARD("The gateway retries requests exactly five times.");
const REGENERATED = CARD("Retries happen three times.");
const PATCHED = CARD("The gateway retries requests exactly three times.");
const MINE = "Our worker retries five times before giving up.";

const visualizeDialog = (p: Page) => p.getByRole("dialog", { name: "Visualize" });
const updateDialog = (p: Page) => p.getByRole("dialog", { name: "Update from new content" });
const reviewBar = (p: Page) => p.getByRole("region", { name: "AI changes to review" });

/** Answers the AI host like a model would; records each task asked. */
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
      const said = limits ? (/Retries happen three times/.test(prompt) ? REGENERATED : BEFORE) : "The payments team owns the gateway and is on call for it during business hours.";
      text = JSON.stringify({ version: 1, template: "sectioned", nodes: [{ id: "n1", type: "text", content: { markdown: said } }], relationships: [], metadata: { takeaway: limits ? "The gateway absorbs bursts." : "Payments own the gateway." } });
    } else if (task === "relate_offers") {
      text = JSON.stringify({ relations: [...prompt.matchAll(/^(o\d+)\n {2}The fact was:/gm)].map((m) => ({ id: m[1], relation: "same", subject: "retries" })) });
    } else if (task === "relate_change") {
      // The smallest edit in the card's own words, only where the card says "five".
      text = JSON.stringify({ changes: [...prompt.matchAll(/^(u\d+)\n {2}The card says: (.*)$/gm)].map((m) => ({ id: m[1], edits: /\bfive\b/.test(m[2]!) ? [{ find: "five", replace: "three" }] : [] })) });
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

type El = { id: string; isDeleted?: boolean; customData?: { acute?: { documentId?: string } } };
type Dev = { api: { getSceneElements(): El[] }; store: { get(id: string): { snapshot: unknown } | null } };
/** The live blocks whose document mentions `needle`. */
const blocksSaying = (p: Page, needle: string) =>
  p.evaluate((n) => {
    const dev = (window as unknown as { __acuteDev: Dev }).__acuteDev;
    return dev.api.getSceneElements().flatMap((el) => {
      const id = el.customData?.acute?.documentId;
      return !el.isDeleted && id && JSON.stringify(dev.store.get(id)?.snapshot ?? "").includes(n) ? [el.id] : [];
    });
  }, needle);

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("an escalated change on a card in the model's words gets a small edit in those words; the user's card is offered the change", async ({ page }, info) => {
  const tasks = await answerLocally(page);
  await openApp(page);
  await connectFakeKey(page);
  await pasteText(page, MINE, { x: 260, y: 640 });

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Visualize content…" }).click();
  await visualizeDialog(page).getByRole("textbox").first().fill(NOTES);
  // The answered model already words the card its own way; distil would only add its own calls.
  const distil = visualizeDialog(page).getByRole("checkbox", { name: /Distil into key ideas/ });
  if ((await distil.count()) && (await distil.isChecked())) await distil.uncheck();
  await visualizeDialog(page).getByRole("button", { name: "Visualize", exact: true }).click();
  await expect(reviewBar(page)).toBeVisible({ timeout: 30_000 });
  expect(tasks, "the notes were outlined by the (answered) model").toContain("outline_document");
  await reviewBar(page).getByRole("button", { name: "Accept all" }).click();
  await expect(reviewBar(page)).toBeHidden();
  await expect.poll(() => blocksSaying(page, "exactly five times")).toHaveLength(1);
  const card = (await blocksSaying(page, "exactly five times"))[0]!;
  const mine = (await blocksSaying(page, MINE))[0]!;

  tasks.length = 0;
  const surface = await openAskAI(page, card);
  await (await action(surface, "Update from new content")).click();
  await updateDialog(page).getByRole("textbox").fill(NOTES.replace("five times", "three times"));
  await updateDialog(page).getByRole("button", { name: "Update", exact: true }).click();
  const bar = reviewBar(page);
  await expect(bar).toBeVisible({ timeout: 30_000 });
  console.log(`[unclear-check] update tasks: ${tasks.join(", ")}`);
  expect(tasks, "the unclear change was asked about").toContain("relate_change");
  await bar.getByRole("button", { name: "Review", exact: true }).click();
  console.log(`[unclear-check] review: ${(await bar.innerText()).replace(/\s+/g, " ")}`);
  await page.screenshot({ path: info.outputPath("unclear-review.png") });

  const decisions = bar.getByRole("list", { name: "Changes that need your input" });
  // The escalation stays a decision; its proposal is the card with one value changed, in the card's own words.
  const conflict = decisions.getByRole("listitem", { name: /^Conflict:/ });
  await expect(conflict).toHaveCount(1);
  await expect(conflict).toContainText("AI suggests a small edit in the card's own words: “five” → “three”");
  await expect(conflict.getByLabel("Proposed version")).toContainText("The gateway retries requests exactly three times.");
  await expect(conflict.getByLabel("Proposed version")).not.toContainText("Retries happen three times.");
  // U9: the user's card is offered the change although the source card's change escalated.
  const offer = decisions.getByRole("listitem", { name: /^Elsewhere: Our worker retries five times/ });
  await expect(offer).toBeVisible();

  // "Accept all" never applies the suggestion by itself: the user applies it, and updates their own card too.
  await conflict.getByRole("button", { name: "Apply update" }).click();
  await offer.getByRole("button", { name: "Update this too" }).click();
  await bar.getByRole("button", { name: /^Accept all/ }).click();
  await expect(bar).toBeHidden();
  await expect.poll(() => blocksSaying(page, PATCHED)).toEqual([card]);
  expect(await blocksSaying(page, "exactly five times")).toEqual([]);
  expect(await blocksSaying(page, "Retries happen three times.")).toEqual([]);
  await expect.poll(() => blocksSaying(page, "Our worker retries three times before giving up.")).toEqual([mine]);
});
