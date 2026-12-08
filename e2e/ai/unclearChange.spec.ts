/**
 * U9 and the "unclear change" step against a real model (intelligent-update-engine-plan §19.13). Distil notes (the development
 * default): the model words the source's cards its own way, so an update can't patch the changed fact on them and escalates it.
 * - U9 (hard): the user's own card that repeats the fact is still offered the change — the source's text change is a changed fact.
 * - Unclear step (soft, the model's wording decides whether a card escalates at all): an escalated card's proposed version is a
 *   small edit in its own words ("AI suggests a small edit…"), not the source's new sentence.
 *
 *   ACUTE_AI_DECISION_MODEL=google/gemini-2.5-flash npm run test:e2e:ai -- --yes --provider=aicredits -c <config> --trace off --output <dir> e2e/ai/unclearChange.spec.ts
 */
import { expect, test, type Request } from "@playwright/test";
import { action, aiTaskOf, openApp, openAskAI, pasteText, recordAIRequests } from "../helpers";
import { connectAI } from "../aiProvider";
import { reviewBar, updateDialog, visualizeDialog } from "../aiReview";

const AI_TIMEOUT = 360_000;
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

type Dev = { api: { getSceneElements(): { id: string; isDeleted?: boolean; customData?: { acute?: { documentId?: string } } }[] }; reconciliation(id: string): Promise<{ link: { contentSourceId: string } | null } | null> };

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("a fact changed on distil notes is offered on the user's card; an escalated card gets a small edit in its own words", async ({ page }, info) => {
  test.setTimeout(1_200_000);
  const requests: Request[] = recordAIRequests(page);
  await openApp(page);
  await connectAI(page);
  await pasteText(page, "Our worker retries five times before giving up.", { x: 260, y: 640 });

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Visualize content…" }).click();
  await visualizeDialog(page).getByRole("textbox").first().fill(GATEWAY);
  // Distil: the model words the cards its own way (ticked by default in development builds; ticked here on purpose).
  const distil = visualizeDialog(page).getByRole("checkbox", { name: /Distil into key ideas/ });
  if ((await distil.count()) && !(await distil.isChecked())) await distil.check();
  await visualizeDialog(page).getByRole("button", { name: "Visualize", exact: true }).click();
  await expect(reviewBar(page)).toBeVisible({ timeout: AI_TIMEOUT });
  await reviewBar(page).getByRole("button", { name: /^Accept all/ }).click();
  await expect(reviewBar(page)).toBeHidden();

  const element = await page.evaluate(async () => {
    const d = (window as unknown as { __acuteDev: Dev }).__acuteDev;
    for (const el of d.api.getSceneElements()) {
      if (el.isDeleted || !el.customData?.acute?.documentId) continue;
      if ((await d.reconciliation(el.id))?.link) return el.id;
    }
    return null;
  });
  requests.length = 0;
  const surface = await openAskAI(page, element!);
  await (await action(surface, "Update from new content")).click();
  await updateDialog(page).getByRole("textbox").fill(GATEWAY.replace("five times", "three times"));
  await updateDialog(page).getByRole("button", { name: "Update", exact: true }).click();
  const bar = reviewBar(page);
  await expect(bar).toBeVisible({ timeout: AI_TIMEOUT });
  const tasks = requests.filter((r) => r.method() === "POST").map(aiTaskOf).filter(Boolean);
  console.log(`[unclear-live] model calls: ${tasks.join(", ")}`);
  for (const r of requests.filter((q) => q.method() === "POST" && aiTaskOf(q) === "relate_change")) console.log(`[unclear-live] relate_change reply: ${((await (await r.response())?.text().catch(() => "")) ?? "").slice(0, 500)}`);
  await bar.getByRole("button", { name: "Review", exact: true }).click();
  const summary = (await bar.innerText()).replace(/\s+/g, " ");
  console.log(`[unclear-live] review: ${summary}`);
  await page.screenshot({ path: info.outputPath("unclear-review.png") });

  // U9: the user's card that repeats the fact is offered the change, however the source's own card was worded.
  const offers = bar.getByRole("list", { name: "Changes that need your input" });
  await expect(offers.getByRole("listitem", { name: /^Elsewhere: Our worker retries five times/ })).toBeVisible();
  // The unclear step, when a source card escalated: its proposal is a small edit in the card's own words.
  if (/too much to apply on its own/.test(summary) || tasks.includes("relate_change")) expect.soft(summary).toContain("AI suggests a small edit in the card's own words");
  else info.annotations.push({ type: "unclear step", description: "no source card escalated this run (the model's wording patched cleanly)" });
});
