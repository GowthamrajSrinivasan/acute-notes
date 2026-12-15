/**
 * The layout grammar an MCP client reads before composing a card (`get_layout_grammar`, note-taking-modes plan §4.3):
 * which layout suits which content (`CHOOSING`), the card library's own syntax rules and component signatures
 * (`acuteCardLibrary.prompt`), the limits and rules the canvas checks (`layoutCheck.ts`), and one worked example per
 * layout. Any client can compose from this alone.
 *
 * The library's prompt is written for one root (`createLibrary({ root: "IdeaCard" })`, which the in-app Notes view
 * relies on), so it says every program must start `root = IdeaCard(...)`. A card's root may be any layout, so those
 * lines are rewritten here (`anyRoot`); a client that believed them drew everything as an IdeaCard (2026-12-15).
 */
import { LAYOUT_LIMITS } from "./layoutCheck";
import { acuteCardLibrary } from "./library";

/** The layouts a card's `root` may be, in the order a client should consider them. */
export const ROOT_LAYOUTS = ["IdeaCard", "FlowDiagram", "Timeline", "DecisionCard", "ComparisonTable", "Callout"] as const;

/** Which layout suits which content: the first thing a client reads. */
const CHOOSING = [
  "## Choosing a layout",
  "",
  "Make one card per idea or topic, and draw each with the layout that fits its content. A set of notes normally uses several different layouts:",
  "- one key idea, rule or fact (optionally with its source) → IdeaCard",
  "- steps or stages in order (a process, a pipeline, a how-to) → FlowDiagram",
  "- dated or ordered events (history, a rollout, an incident) → Timeline",
  "- a choice between options (with pros, cons and what was chosen) → DecisionCard",
  "- a few things compared by the same attributes (plans, tools, versions) → ComparisonTable",
  "- a warning, caveat, open question or confirmation that must stand out → Callout (on its own, or in an IdeaCard's `extras`)",
  "- study material, only when the user asks for it → QuizCard or Flashcard",
].join("\n");

export const LAYOUT_EXAMPLES: readonly { layout: string; use: string; lang: string }[] = [
  {
    layout: "IdeaCard",
    use: "one idea with its sources (the default)",
    lang: [`root = IdeaCard("Retry policy", "Jobs retry 5 times, then give up.", "high", [c1])`, `c1 = CitationChip("u3")`].join("\n"),
  },
  {
    layout: "IdeaCard with a Callout",
    use: "an idea with a caveat the reader must not miss",
    lang: [`root = IdeaCard("Idempotent jobs", "A retry can never charge a customer twice.", "high", [], null, [w])`, `w = Callout("warning", "A job that isn't idempotent must not be retried.")`].join("\n"),
  },
  {
    layout: "Callout",
    use: "a warning or caveat on its own",
    lang: `root = Callout("warning", "Retries stop after 5 attempts; nothing retries after that.")`,
  },
  {
    layout: "Timeline",
    use: "dated or ordered events",
    lang: [`root = Timeline("Release", [e1, e2])`, `e1 = TimelineEvent("Monday", "Build")`, `e2 = TimelineEvent("Tuesday", "Deploy", "Only after QA sign-off")`].join("\n"),
  },
  {
    layout: "FlowDiagram",
    use: "steps in order",
    lang: `root = FlowDiagram("Release pipeline", ["Build", "QA sign-off", "Deploy"], ["CI builds and tests", "A QA engineer signs off", "The release manager deploys"])`,
  },
  {
    layout: "DecisionCard",
    use: "a question, its options and the choice",
    lang: [`root = DecisionCard("Which database?", [o1, o2], "Postgres", "The team already runs it.")`, `o1 = DecisionOption("Postgres", ["Team knows it"], ["Needs tuning"])`, `o2 = DecisionOption("MySQL")`].join("\n"),
  },
  {
    layout: "ComparisonTable",
    use: "a few entities by the same attributes",
    lang: `root = ComparisonTable(["", "Free", "Team"], [["Storage", "5 GB", "200 GB"], ["Price", "$0", "$10 per user"]])`,
  },
];

const RULES = [
  "A layout is how the card is DRAWN; its Markdown stays the card's text (search, export and study read the Markdown). Write the Markdown first, then a layout that shows the same facts.",
  `\`root\` may be any of ${ROOT_LAYOUTS.join(", ")} (or QuizCard / Flashcard for study material); pick it with "Choosing a layout" above.`,
  "Static only: the only calls are the components above. No Query, Mutation, Action, OpenUrl, builtin functions or $state — they are refused.",
  "Every number the layout shows must appear in the card's Markdown or in a passage it cites; a new number is refused.",
  "Cite passages only with `sourceId` (one of the open canvas's content sources) and that source's unit ids, e.g. CitationChip(\"u3\"); an id the source doesn't have is refused.",
  "A phrase mostly in words the Markdown doesn't use is accepted but flagged to the user in the review.",
  `Limits: ${LAYOUT_LIMITS.chars} characters of Lang, ${LAYOUT_LIMITS.statements} statements, ${LAYOUT_LIMITS.components} components, ${LAYOUT_LIMITS.textChars} characters of visible text.`,
  "Passing these checks means nothing mechanical was found — not that the layout is right. Every layout waits for the user's review; nothing changes until they accept.",
];

const ANY_ROOT = "<Layout>";

/**
 * The library prompt's single-root lines, made true for cards: `root` is whichever layout was chosen. Its generic
 * "charts for trends, forms for input" hint names components this library doesn't have, so it points at CHOOSING.
 */
function anyRoot(prompt: string): string {
  return prompt
    .replace(/every program must define `root = IdeaCard\(\.\.\.\)`/g, `every program must define \`root = ${ANY_ROOT}(...)\`, where ${ANY_ROOT} is the layout you chose (${ROOT_LAYOUTS.join(", ")})`)
    .replace(/root = IdeaCard\(\.\.\.\)/g, `root = ${ANY_ROOT}(...)`)
    .replace(/- Choose components that best represent the content \([^)]*\)/g, '- Choose the layout with "Choosing a layout" above; use only the components listed here');
}

/** The grammar text, bounded. */
export function layoutGrammar(): string {
  const library = anyRoot(
    acuteCardLibrary.prompt({
      preamble: `Compose ONE canvas card as OpenUI Lang for Acute-Notes. The card's Markdown is its text; this layout is how it is drawn.\n\n${CHOOSING}`,
      additionalRules: RULES,
    }),
  );
  const examples = LAYOUT_EXAMPLES.map((e) => `### ${e.layout} — ${e.use}\n\n${e.lang}`).join("\n\n");
  return `${library}\n\n## Examples\n\n${examples}`;
}
