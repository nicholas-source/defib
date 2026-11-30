"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import manifest from "@/data/manifest.json";
import { CheckContract } from "../components/CheckContract";
import styles from "../page.module.css";

const EXAMPLES = [
  { label: "A stranger's contract that reverted, then went dark", address: "0x35c0c5fc4c4b4c09848d73def2119fd09d882d16" },
  { label: "A stranger's contract that was working when it went dark", address: "0x81b65db6ae4454739edcdd97b3dae345388ab009" },
  { label: "Defib's Heartbeat patient", address: "0x640097f462738d3b50f065a4357da67fd8e1e98f" },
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
