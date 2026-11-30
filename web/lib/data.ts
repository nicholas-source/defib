import "server-only";
import { cacheLife } from "next/cache";
import { loadWard } from "./ward";
import { census } from "./census";

/** Server-rendered snapshot of the ward, so the landing page shows real data before any JavaScript. */
export async function wardSnapshot() {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 600 });
  return loadWard();
}

export async function censusSnapshot() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  return census(24);
}
