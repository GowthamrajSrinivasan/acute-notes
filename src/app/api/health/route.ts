import { isMcpFeatureEnabled, isMcpOAuthEnabled } from "@/config/features";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json(
    {
      status: "ok",
      mcpEnabled: isMcpFeatureEnabled(),
      oauthEnabled: isMcpOAuthEnabled(),
    },
    { status: 200, headers: { "cache-control": "no-store" } },
  );
}
