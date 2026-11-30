import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export const VIDEO = "https://youtu.be/A69T9Uf_2kc";
import styles from "./header.module.css";


export function Mark() {
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
      <rect x="2" y="7" width="28" height="18" rx="3" fill="currentColor" />
      <circle cx="8" cy="16" r="2.4" fill="var(--paper)" />
      <path d="M12.5 16h3l1.6-5 2.6 10 1.8-5h4" fill="none" stroke="var(--paper)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand} aria-label="Defib home">
          <Mark />
          <span className={styles.word}>Defib</span>
        </Link>
        <nav className={styles.nav} aria-label="Main">
          <Link href="/#how" className={styles.wide}>
            How it works
          </Link>
          <Link href="/ward">Ward</Link>
          <Link href="/check">Check</Link>
          <Link href="/#model" className={styles.wide}>
            Model
          </Link>
        </nav>
        <a href={VIDEO} target="_blank" rel="noreferrer" className={styles.video}>
          <span className={styles.wide}>Watch the 2:42 </span>demo <ArrowUpRight size={14} strokeWidth={1.5} />
        </a>
      </div>
    </header>
  );
}
