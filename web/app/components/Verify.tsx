"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import styles from "./verify.module.css";

const CHECKS = [
  {
    what: "A broken patient is still dark: Defib refused to pay its debt",
    cmd: 'cast call 0x8888888888888888888888888888888888888888 "debt(address)(uint256)" 0x8F183894aE907ed7711B50C10c5211EdEbEd1a83 --rpc-url https://lasna-rpc.rnk.dev/',
  },
  {
    what: "Ask Defib what it would decide for a patient right now (runs the network on-chain)",
    cmd: 'cast call 0x4AD69E17A1ED7e1199F7BA8EBbf17c3d6BCA967a "triage(address)(uint8,int256,int256[6])" 0x163D303864E29bd78A91BEfC4423bD5854d49568 --rpc-url https://lasna-rpc.rnk.dev/',
  },
  {
    what: "Count the incidents the pager has recorded on Ethereum Sepolia",
    cmd: 'cast call 0x3E684DFA2C849CF4385C964004F5F7Dae95E96af "count()(uint256)" --rpc-url https://ethereum-sepolia-rpc.publicnode.com',
  },
];

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={styles.copy}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      aria-label={done ? "Copied" : "Copy command"}
    >
      {done ? <Check size={14} strokeWidth={1.5} /> : <Copy size={14} strokeWidth={1.5} />}
      {done ? "Copied" : "Copy"}
    </button>
  );
}

export function Verify() {
  return (
    <div className={styles.wrap}>
      <p className={styles.lead}>No wallet, no keys, only Foundry&rsquo;s cast. Every on-chain number on this page can be re-read from the chain, and the model numbers reproduce from the repository&rsquo;s model/ folder.</p>
      {CHECKS.map((c) => (
        <div key={c.cmd} className={styles.item}>
          <div className={styles.what}>{c.what}</div>
          <div className={styles.cmdRow}>
            <code className={styles.cmd}>{c.cmd}</code>
            <CopyButton text={c.cmd} />
          </div>
        </div>
      ))}
    </div>
  );
}
