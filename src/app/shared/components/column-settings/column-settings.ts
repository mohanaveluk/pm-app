import { Signal, computed, signal } from '@angular/core';

/** One column a list can show. alwaysVisible: not offered in Column Settings. */
export interface ColumnDef {
  key: string;
  label: string;
  alwaysVisible?: boolean;
}

/**
 * The columns a list shows, chosen in Column Settings and remembered in this
 * browser (localStorage, one key per list). Columns added to a list later
 * follow `defaultHidden`, because only the user's own choices are stored.
 */
export class ColumnSettings {
  private readonly hidden = signal<ReadonlySet<string>>(new Set());
  /** The keys shown, in the order of the definitions — for *matHeaderRowDef / *matRowDef. */
  readonly displayed: Signal<string[]>;
  /** The columns offered in Column Settings. */
  readonly choosable: ColumnDef[];

  constructor(
    readonly defs: ColumnDef[],
    private readonly storageKey: string,
    private readonly defaultHidden: readonly string[] = [],
  ) {
    this.choosable = defs.filter((d) => !d.alwaysVisible);
    this.hidden.set(this.load());
    this.displayed = computed(() => this.defs.filter((d) => d.alwaysVisible || !this.hidden().has(d.key)).map((d) => d.key));
  }

  isVisible(key: string): boolean { return !this.hidden().has(key); }

  toggle(key: string): void {
    if (this.defs.find((d) => d.key === key)?.alwaysVisible) return;
    const next = new Set(this.hidden());
    if (next.has(key)) next.delete(key); else next.add(key);
    this.hidden.set(next);
    this.save(next);
  }

  reset(): void {
    const next = new Set(this.defaultHidden);
    this.hidden.set(next);
    try { localStorage.removeItem(this.storageKey); } catch { /* storage unavailable */ }
  }

  /** How many optional columns are shown. */
  readonly visibleCount = computed(() => this.choosable.filter((d) => !this.hidden().has(d.key)).length);

  /** Stored: { shown: [...], hidden: [...] } — the user's choices only. */
  private load(): Set<string> {
    const hidden = new Set(this.defaultHidden);
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return hidden;
      const saved = JSON.parse(raw) as { shown?: string[]; hidden?: string[] };
      for (const k of saved.shown ?? []) hidden.delete(k);
      for (const k of saved.hidden ?? []) hidden.add(k);
    } catch { /* corrupt preference — defaults */ }
    return hidden;
  }

  private save(hidden: ReadonlySet<string>): void {
    const keys = this.choosable.map((d) => d.key);
    try {
      localStorage.setItem(this.storageKey, JSON.stringify({
        shown: keys.filter((k) => !hidden.has(k)), hidden: keys.filter((k) => hidden.has(k)),
      }));
    } catch { /* storage unavailable — the choice lasts for this visit */ }
  }
}
