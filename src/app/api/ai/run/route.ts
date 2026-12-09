/**
 * One-shot AI generate (F35). Node runtime — this Next.js version's default
 * (the Edge Runtime is deprecated; see
 * node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/02-route-segment-config/runtime.md,
 * read before writing this file per AGENTS.md) — required anyway since the
 * Copilot SDK spawns a CLI process and cannot run on Edge.
 */
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { aiFeatureDisabledResponse } from "@/config/features";
import { getHostRuntime, resolveHostInput, toErrorResponse } from "../aiHost";

export async function POST(req: NextRequest): Promise<Response> {
  const disabled = aiFeatureDisabledResponse();
  if (disabled) return disabled;
  // The request's own signal (performance audit 2026-12-09): a run the user cancelled, or a browser that went away, stops its
  // model call instead of running on, billed, until the task's timeout (up to 180 s). The decide, judge and stream routes do the same.
  const resolved = await resolveHostInput(req, req.signal);
  if ("response" in resolved) return resolved.response;

  try {
    const response = await getHostRuntime().generate(resolved.input);
    return NextResponse.json(response);
  } catch (err) {
    return toErrorResponse(err);
  }
}
