import { cacheLife } from "next/cache";
import { loadWard } from "@/lib/ward";

async function cachedWard() {
  "use cache";
  cacheLife({ stale: 5, revalidate: 6, expire: 60 });
  return loadWard();
}

export async function GET() {
  try {
    return Response.json(await cachedWard());
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
