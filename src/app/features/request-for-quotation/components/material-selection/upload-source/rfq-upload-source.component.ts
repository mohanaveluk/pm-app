import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RfqMaterialListRow } from '../../../models/rfq.model';
import { RfqService } from '../../../services/rfq.service';
import { RfqExistingUploadLine, RfqUploadSelection } from '../material-selection.model';

export const MATERIAL_LIST_ACCEPT = '.xlsx,.csv,.pdf';
const MAX_BYTES = 5 * 1024 * 1024;

interface UploadedList {
  uid: number;
  file: File;
  pdf: boolean;
  rows: RfqMaterialListRow[];
  /** Row numbers picked from the file. */
  picked: ReadonlySet<number>;
  skipped: string[];
}

/**
 * Upload File source: an Excel / CSV material list (Sr# | Material Name | Unit
 * | RFQ Quantity) is read here and its rows can be picked — all or some, ticked
 * rows first. A PDF is attached as it is, with one lump-sum line. Nothing is
 * stored until the buyer applies the selection (the workspace uploads the file
 * then). Uploading a list never stops the other sources from being used.
 */
@Component({
  selector: 'app-rfq-upload-source',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressSpinnerModule, MatTooltipModule],
  templateUrl: './rfq-upload-source.component.html',
  styleUrls: ['../material-selection.shared.scss'],
})
export class RfqUploadSourceComponent implements OnInit {
  private readonly service = inject(RfqService);
  private uid = 0;

  readonly selectionChange = output<RfqUploadSelection[]>();
  /** Uploaded lines already on the RFQ: they start ticked (untick to remove them). */
  readonly existing = input<RfqExistingUploadLine[]>([]);
  readonly keptChange = output<string[]>();
  protected readonly kept = signal<ReadonlySet<string>>(new Set());
  /** The lines already on the RFQ, by list — ticked first. */
  protected readonly existingGroups = computed(() => {
    const kept = this.kept();
    const groups = new Map<string, RfqExistingUploadLine[]>();
    for (const l of this.existing()) groups.set(l.listName, [...(groups.get(l.listName) ?? []), l]);
    return [...groups.entries()].map(([name, lines]) => ({
      name,
      lines: [...lines].sort((a, b) => Number(kept.has(b.key)) - Number(kept.has(a.key))),
      keptCount: lines.filter((l) => kept.has(l.key)).length,
    }));
  });

  ngOnInit(): void { this.kept.set(new Set(this.existing().map((l) => l.key))); }

  protected isKept(key: string): boolean { return this.kept().has(key); }
  protected toggleKept(keys: string[], on: boolean): void {
    this.kept.update((s) => {
      const next = new Set(s);
      for (const k of keys) { if (on) next.add(k); else next.delete(k); }
      return next;
    });
    this.keptChange.emit([...this.kept()]);
  }
  protected keysOf(lines: RfqExistingUploadLine[]): string[] { return lines.map((l) => l.key); }

  protected readonly accept = MATERIAL_LIST_ACCEPT;
  protected readonly lists = signal<UploadedList[]>([]);
  protected readonly reading = signal(false);
  protected readonly downloading = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Each list's rows, ticked first. */
  protected readonly view = computed(() => this.lists().map((l) => ({
    ...l,
    sorted: [...l.rows].sort((a, b) => Number(l.picked.has(b.row)) - Number(l.picked.has(a.row)) || a.row - b.row),
    all: l.rows.length > 0 && l.picked.size === l.rows.length,
    some: l.picked.size > 0 && l.picked.size < l.rows.length,
  })));

  protected async onFiles(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    this.reading.set(true);
    this.error.set(null);
    const problems: string[] = [];
    try {
      for (const file of files) {
        const name = file.name.toLowerCase();
        const pdf = name.endsWith('.pdf');
        if (!pdf && !name.endsWith('.xlsx') && !name.endsWith('.csv')) { problems.push(`${file.name}: upload an Excel (.xlsx), CSV or PDF file`); continue; }
        if (file.size > MAX_BYTES) { problems.push(`${file.name} is larger than 5 MB`); continue; }
        if (this.lists().some((l) => l.file.name.toLowerCase() === name)) { problems.push(`${file.name} is already in the list`); continue; }
        if (pdf) {
          this.lists.update((ls) => [...ls, { uid: ++this.uid, file, pdf, rows: [], picked: new Set(), skipped: [] }]);
          continue;
        }
        try {
          const parsed = (await lastValueFrom(this.service.parseMaterialList(file))).data;
          if (!parsed.items.length) { problems.push(`${file.name}: no materials could be read. ${parsed.errors.slice(0, 3).join('; ')}`); continue; }
          this.lists.update((ls) => [...ls, {
            uid: ++this.uid, file, pdf, rows: parsed.items, picked: new Set(parsed.items.map((r) => r.row)), skipped: parsed.errors,
          }]);
        } catch (err) {
          const m = (err as HttpErrorResponse)?.error?.message;
          problems.push(`${file.name}: ${m ? (Array.isArray(m) ? m.join(' ') : m) : 'it could not be read'}`);
        }
      }
    } finally {
      this.reading.set(false);
      if (problems.length) this.error.set(problems.join(' · '));
      this.emit();
    }
  }

  protected isPicked(list: UploadedList, row: RfqMaterialListRow): boolean { return list.picked.has(row.row); }

  protected toggleRow(uid: number, row: number, on: boolean): void {
    this.updateList(uid, (l) => {
      const picked = new Set(l.picked);
      if (on) picked.add(row); else picked.delete(row);
      return { ...l, picked };
    });
  }

  protected toggleAll(uid: number, on: boolean): void {
    this.updateList(uid, (l) => ({ ...l, picked: new Set(on ? l.rows.map((r) => r.row) : []) }));
  }

  protected remove(uid: number): void {
    this.lists.update((ls) => ls.filter((l) => l.uid !== uid));
    this.emit();
  }

  protected async downloadTemplate(): Promise<void> {
    if (this.downloading()) return;
    this.downloading.set(true);
    try {
      await this.service.downloadMaterialListTemplate();
    } catch {
      this.error.set('Unable to download the template.');
    } finally {
      this.downloading.set(false);
    }
  }

  private updateList(uid: number, fn: (l: UploadedList) => UploadedList): void {
    this.lists.update((ls) => ls.map((l) => (l.uid === uid ? fn(l) : l)));
    this.emit();
  }

  private emit(): void {
    this.selectionChange.emit(this.lists()
      .filter((l) => l.pdf || l.picked.size)
      .map((l) => ({ file: l.file, pdf: l.pdf, rows: l.rows.filter((r) => l.picked.has(r.row)) })));
  }
}
