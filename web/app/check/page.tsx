"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import manifest from "@/data/manifest.json";
import { CheckContract } from "../components/CheckContract";
import styles from "../page.module.css";

const EXAMPLES = [
  { label: "A stranger's contract that reverted, then went dark", address: "0x35c0c5fc4c4b4c09848d73def2119fd09d882d16" },
  { label: "A stranger's contract that was working when it went dark", address: "0x81b65db6ae4454739edcdd97b3dae345388ab009" },
  { label: "Defib's Silent patient: no reverts, the network decides", address: "0x2dc46202ab8847a860263d91b057d50b36bd66fa" },
];

function WithParams() {
  const q = useSearchParams();
  const a = q.get("address") ?? "";
  return <CheckContract key={a} initial={/^0x[0-9a-fA-F]{40}$/.test(a) ? a : ""} examples={EXAMPLES} threshold={manifest.weights.escalate_at / 1e6} />;
}

export default function CheckPage() {
  return (
    <main className={styles.main} style={{ paddingTop: "2.5rem" }}>
      <Suspense fallback={null}>
        <WithParams />
      </Suspense>
    </main>
  );
}
