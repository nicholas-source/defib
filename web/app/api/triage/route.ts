import type { NextRequest } from "next/server";
import { isAddress, triage } from "@/lib/triage";

export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address")?.trim() ?? "";
  if (!isAddress(address)) {
    return Response.json({ error: "Enter a contract address: 0x followed by 40 hex characters." }, { status: 400 });
  }
  try {
    return Response.json(await triage(address, req.nextUrl.searchParams.get("mcp") !== "0"));
  } catch (e) {
    return Response.json({ error: `Lasna RPC failed: ${(e as Error).message}` }, { status: 502 });
  }
}
