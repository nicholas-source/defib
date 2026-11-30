import type { NextRequest } from "next/server";
import { isAddress, mcpHealth } from "@/lib/triage";

/** Reactive MCP's get_rc_health for one contract: the independent second opinion, fetched separately because it is slower. */
export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address")?.trim() ?? "";
  if (!isAddress(address)) return Response.json({ error: "Enter a contract address." }, { status: 400 });
  return Response.json(await mcpHealth(address.toLowerCase()));
}
