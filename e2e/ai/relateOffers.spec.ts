/**
 * #20 Phase A against a real model (`.ai/docs/update-engine/relate-offers-proposal-2026-11-29.md` §4 gate 3): the AI check on
 * "Update this too" offers. Run (the decision model the pair measurement passed with):
 *
 *   ACUTE_AI_DECISION_MODEL=google/gemini-2.5-flash npm run test:e2e:ai -- --yes --provider=aicredits --trace off --output <dir> e2e/ai/relateOffers.spec.ts
 *
 * Notes outlined by the model, and the user's own cards pasted in known words: one states the fact ("Our worker retries five
 * times…"), two share its words and number but are about something else ("Timeouts happen five times…", "Deploys happen five
 * times…"). Word overlap offers all three; the check must leave only the worker card offered, list the other two as related with
 * the AI's reason, and edit nothing but what the user accepts. Model calls and the review are logged.
 */
import { expect, test, type Page, type Request } from "@playwright/test";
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

const SAME = "Our worker retries five times before giving up.";
const TIMEOUTS = "Timeouts happen five times before an alert.";
const DEPLOYS = "Deploys happen five times a week.";

type Dev = {
  api: { getSceneElements(): { id: string; isDeleted?: boolean; customData?: { acute?: { documentId?: string } } }[] };
  store: { get(id: string): { snapshot: unknown } | null };
  reconciliation(id: string): Promise<{ link: { contentSourceId: string } | null } | null>;
  contentSource(id: string): Promise<{ source: { tier: string } } | null>;
};

const textOf = (p: Page, id: string) =>
  p.evaluate((i) => {
    const d = (window as unknown as { __acuteDev: Dev }).__acuteDev;
    const doc = d.api.getSceneElements().find((e) => e.id === i && !e.isDeleted)?.customData?.acute?.documentId;
    const plain = (n: unknown): string =>
      typeof n === "string" ? n : Array.isArray(n) ? n.map(plain).join("") : n && typeof n === "object" ? `${typeof (n as { text?: unknown }).text === "string" ? (n as { text: string }).text : ""}${"content" in (n as object) ? plain((n as { content: unknown }).content) : ""}` : "";
    return plain(doc ? d.store.get(doc)?.snapshot : null).replace(/\s+/g, " ").trim();
  }, id);
const sourceOf = (p: Page) =>
  p.evaluate(async () => {
    const d = (window as unknown as { __acuteDev: Dev }).__acuteDev;
    for (const el of d.api.getSceneElements()) {
      if (el.isDeleted || !el.customData?.acute?.documentId) continue;
      const link = (await d.reconciliation(el.id))?.link;
      if (link) return { sourceId: link.contentSourceId, element: el.id, tier: (await d.contentSource(link.contentSourceId))?.source.tier ?? null };
    }
    return null;
  });

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("the AI check leaves only the card that states the changed fact offered; the others are listed with its reason", async ({ page }, info) => {
  test.setTimeout(1_200_000);
  const requests: Request[] = recordAIRequests(page);
  await openApp(page);
  await connectAI(page);

  const same = await pasteText(page, SAME, { x: 260, y: 640 });
  const timeouts = await pasteText(page, TIMEOUTS, { x: 700, y: 640 });
  const deploys = await pasteText(page, DEPLOYS, { x: 1140, y: 640 });

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Visualize content…" }).click();
  await visualizeDialog(page).getByRole("textbox").first().fill(GATEWAY);
  // Production's notes (distil is ticked by default only in development builds): cards keep the source's wording, so an update
  // patches the changed fact in place. A distilled card reworded by the model ("retries requests exactly five times") makes the
  // update a "needs your input" change instead, which offers nothing elsewhere (the first live run, 2026-11-29).
  const distil = visualizeDialog(page).getByRole("checkbox", { name: /Distil into key ideas/ });
  if ((await distil.count()) && (await distil.isChecked())) await distil.uncheck();
  await visualizeDialog(page).getByRole("button", { name: "Visualize", exact: true }).click();
  await expect(reviewBar(page)).toBeVisible({ timeout: AI_TIMEOUT });
  await reviewBar(page).getByRole("button", { name: /^Accept all/ }).click();
  await expect(reviewBar(page)).toBeHidden();
  const src = (await sourceOf(page))!;
  console.log(`[relate-live] notes tier: ${src.tier}`);
  expect(src.tier, "the notes went through the model").toBe("ai");

  requests.length = 0;
  const surface = await openAskAI(page, src.element);
  await (await action(surface, "Update from new content")).click();
  await updateDialog(page).getByRole("textbox").fill(GATEWAY.replace("five times", "three times"));
  await updateDialog(page).getByRole("button", { name: "Update", exact: true }).click();
  const bar = reviewBar(page);
  await expect(bar).toBeVisible({ timeout: AI_TIMEOUT });
  const tasks = requests.filter((r) => r.method() === "POST").map(aiTaskOf).filter(Boolean);
  console.log(`[relate-live] update model calls: ${tasks.join(", ")}`);
  const relate = requests.filter((r) => r.method() === "POST" && aiTaskOf(r) === "relate_offers");
  for (const [i, r] of relate.entries()) {
    const body = await (await r.response())?.text().catch(() => "(no body)");
    console.log(`[relate-live] relate_offers reply ${i + 1}: ${(body ?? "").slice(0, 600)}`);
  }
  await bar.getByRole("button", { name: "Review", exact: true }).click();
  const summary = (await bar.innerText()).replace(/\s+/g, " ");
  console.log(`[relate-live] review: ${summary}`);
  info.annotations.push({ type: "review", description: summary });
  await page.screenshot({ path: info.outputPath("relate-review.png") });

  expect(tasks, "the offers were checked by the model").toContain("relate_offers");
  const offers = bar.getByRole("list", { name: "Changes that need your input" });
  const offer = offers.getByRole("listitem", { name: /^Elsewhere: Our worker retries five times/ });
  await expect(offer, "the card that states the fact is still offered").toBeVisible();
  await expect(offers.getByRole("listitem", { name: /^Elsewhere:/ }), "nothing else is offered").toHaveCount(1);
  const related = bar.getByRole("list", { name: "Related cards, not changed" });
  await expect(related).toContainText(TIMEOUTS);
  await expect(related).toContainText(DEPLOYS);
  await expect(related).toContainText("AI says it is about");
  // The notice is a 10 s toast: soft, so a slow screenshot can't fail the run.
  await expect.soft(page.getByText(/AI checked \d+ cards elsewhere: 2 are about something else/)).toBeVisible();

  await offer.getByRole("button", { name: "Update this too" }).click();
  await bar.getByRole("button", { name: "Accept all clean changes" }).click();
  await expect(bar).toBeHidden();
  await expect.poll(() => textOf(page, same)).toBe("Our worker retries three times before giving up.");
  expect(await textOf(page, timeouts)).toBe(TIMEOUTS);
  expect(await textOf(page, deploys)).toBe(DEPLOYS);
  await page.screenshot({ path: info.outputPath("relate-after.png") });
});
