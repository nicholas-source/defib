import type { Metadata } from "next";
import { Live } from "../components/Live";
import styles from "../page.module.css";

export const metadata: Metadata = { title: "Ward · Defib", description: "Every patient Defib watches on Reactive Lasna, live." };

export default function WardPage() {
  return (
    <main className={styles.main}>
      <section className={styles.pageHead}>
        <h1 className={styles.pageTitle}>Ward</h1>
        <p className={styles.caption}>
          Every reactive contract Defib watches on Lasna, read live from the system contract&rsquo;s events and refreshed every 8 seconds.
          Click a patient in the incident log to open its full trace.
        </p>
      </section>
      <Live />
    </main>
  );
}
