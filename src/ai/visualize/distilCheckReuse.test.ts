/**
 * The model check after the safety net (performance audit 2026-12-09, approved by the user): the net only adds the source's
 * own words to a card ("From the source" for an exact item still missing after the retry), so a card the check called
 * supported stays supported without another call; a card it didn't is asked again, as before. Mock AI, no model is called.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { distiller, type DistillerOptions } from "@/ai/fidelity/__fixtures__/knowledge/mockDistiller";
import { AIProviderManager } from "@/ai/providerManager";
import { createMockProvider } from "@/ai/providers/mock/mockProvider";
import { createAIRuntime } from "@/ai/runtime";
import { createTaskRegistry } from "@/ai/tasks";
import type { AIRequest, AIResponse } from "@/ai/types";
import { FIDELITY_CONFIG } from "@/config/fidelity";
import { visualizeOutlined } from "./outlined";
import { registerVisualizeTasks } from "./tasks";

const units = [{ key: "u1", text: "## Retries\n\nRetries must stop after 3 attempts, however short the outage.", span: { start: 0, end: 1 } }];

function runtimeOf(respond: (req: AIRequest) => AIResponse) {
  const manager = new AIProviderManager();
  const registry = createTaskRegistry();
  registerVisualizeTasks(registry);
  const spy = vi.fn(respond);
  manager.registerProvider(createMockProvider({ id: "mock", respond: spy }));
  manager.setPrimary("mock");
  const calls = (task: string) => spy.mock.calls.map((c) => c[0] as AIRequest).filter((r) => r.task === task);
  return { runtime: createAIRuntime({ manager, registry }), calls };
}
const mock = (options: DistillerOptions, check?: Parameters<typeof distiller>[1]) => runtimeOf(distiller(options, check));

describe("the model check after the safety net's \"From the source\" lines", () => {
  const initial = FIDELITY_CONFIG.noteModel;
  beforeEach(() => {
    FIDELITY_CONFIG.noteModel = "distil";
  });
  afterEach(() => {
    FIDELITY_CONFIG.noteModel = initial;
  });

  it("a card the check called supported gets the source's number back and is not asked again", async () => {
    const { runtime, calls } = mock({ changeNumberIn: /after 3 attempts/, persistent: true });
    const result = await visualizeOutlined(units, runtime);
    const k = result.knowledge!.sections[0]!;
    expect(k.restored.items.length).toBeGreaterThan(0);
    expect(JSON.stringify(result.raw)).toContain("From the source:");
    // Asked about the cards before and after the retry, never about the card with its "From the source" line.
    expect(calls("check_card_meaning").some((r) => r.prompt.includes("From the source"))).toBe(false);
    expect(Object.values(k.reviews).every((r) => r.checked?.verdict !== "partly" && r.checked?.verdict !== "not_supported")).toBe(true);
  });

  it("a card the check didn't call supported is asked again with its line, as before", async () => {
    const partlyUntilRestored = ({ card }: { card: string }) =>
      /must stop after/i.test(card) && !card.includes("From the source") ? { verdict: "partly", reason: "The number differs from the source." } : { verdict: "supported", reason: "" };
    const { runtime, calls } = mock({ changeNumberIn: /after 3 attempts/, persistent: true }, partlyUntilRestored);
    const result = await visualizeOutlined(units, runtime);
    expect(JSON.stringify(result.raw)).toContain("From the source:");
    expect(calls("check_card_meaning").some((r) => r.prompt.includes("From the source"))).toBe(true);
  });
});
