import type { Metadata } from "next";
import { Suspense } from "react";
import { wardSnapshot } from "@/lib/data";
import { Live } from "../components/Live";
import styles from "../page.module.css";

export const metadata: Metadata = { title: "Ward · Defib", description: "Every reactive contract Defib watches on Lasna, live." };

async function Seeded() {
  let initial = null;
  try {
    initial = await wardSnapshot();
  } catch {
    initial = null;
  }
  return <Live initial={initial} />;
}

export default function WardPage() {
  return (
    <main className={styles.main}>
      <section className={styles.pageHead}>
        <h1 className={styles.pageTitle}>Ward</h1>
        <p className={styles.caption}>
          Every reactive contract Defib watches on Lasna, read from the system contract&rsquo;s events and refreshed every 8 seconds. Open a
          decision to see what Defib saw and why it chose.
        </p>
      </section>
      <Suspense fallback={<Live />}>
        <Seeded />
      </Suspense>
    </main>
  );
}
