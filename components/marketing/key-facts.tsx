import { SHORT_FACTS } from "../../lib/site-content";
import s from "./key-facts.module.css";

/** One quiet line of facts. The full list is in each page's .md copy, where agents read it. */
export function KeyFacts() {
  return <ul className={s.facts} aria-label="Emuly at a glance">
    {SHORT_FACTS.map(f => <li key={f}>{f}</li>)}
  </ul>;
}
