/** Tiny DOM helper. Text always goes in via textContent, never innerHTML. */
type Child = Node | string | null | undefined | false;
type Props = Partial<Record<string, string | boolean | number | ((e: Event) => void)>>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, '').toLowerCase(), v);
    else if (k === 'class') el.className = String(v);
    else if (k === 'text') el.textContent = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}

export function clear(el: HTMLElement): HTMLElement {
  el.replaceChildren();
  return el;
}

/** "today", "tomorrow", "in 3 days", "Jan 4". */
export function dueLabel(due: number, now = Date.now()): string {
  if (due <= now) return 'today';
  const day = (ms: number) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  // Whole calendar days between the two dates (rounded only to absorb daylight-saving hours).
  const diff = Math.round((day(due) - day(now)) / (24 * 3600 * 1000));
  if (diff <= 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff < 7) return `in ${diff} days`;
  return new Date(due).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
