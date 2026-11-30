import { cacheLife } from "next/cache";
import { census } from "@/lib/census";

async function cachedCensus() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  return census(24);
}

export async function GET() {
  try {
    return Response.json(await cachedCensus());
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
