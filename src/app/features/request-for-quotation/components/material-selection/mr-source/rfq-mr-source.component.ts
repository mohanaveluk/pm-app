import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RfqRequisitionOption, RfqSourceItem } from '../../../models/rfq.model';
import { RfqService } from '../../../services/rfq.service';
import { RfqMrSelection } from '../material-selection.model';

/**
 * Material Requisitions source: tick one or more approved requisitions of the
 * RFQ's project, then quote all their lines or only some. A newly ticked
 * requisition starts with every line that still has a balance; lines already
 * on the RFQ stay ticked. Ticked requisitions and lines are listed first.
 */
@Component({
  selector: 'app-rfq-mr-source',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressSpinnerModule, MatTooltipModule],
  templateUrl: './rfq-mr-source.component.html',
  styleUrls: ['../material-selection.shared.scss'],
})
export class RfqMrSourceComponent implements OnInit {
  private readonly service = inject(RfqService);

  readonly options = input.required<RfqRequisitionOption[]>();
  readonly projectId = input<string | null>(null);
  readonly rfqId = input<string | null>(null);
  readonly initialIds = input<string[]>([]);
  readonly initialLineIds = input<string[]>([]);
  readonly selectionChange = output<RfqMrSelection>();

  protected readonly search = signal('');
  protected readonly selectedIds = signal<string[]>([]);
  /** The lines of each ticked requisition, once loaded. */
  protected readonly linesByMr = signal<ReadonlyMap<string, RfqSourceItem[]>>(new Map());
  protected readonly loadingIds = signal<ReadonlySet<string>>(new Set());
  protected readonly error = signal<string | null>(null);
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  /** Lines on the RFQ when the popup opened: they can stay ticked with no balance left. */
  private initiallyOn = new Set<string>();

  /** Ticked requisitions first, then the rest; another project's and closed ones cannot be ticked. */
  protected readonly visibleOptions = computed(() => {
    const term = this.search().trim().toLowerCase();
    const selected = new Set(this.selectedIds());
    const projectId = this.projectId();
    return this.options()
      .map((o) => ({ ...o, selected: selected.has(o.id), otherProject: !!projectId && o.projectId !== projectId }))
      .filter((o) => !term || `${o.mrNumber} ${o.shortDescription ?? ''}`.toLowerCase().includes(term) || o.selected)
      .sort((a, b) => Number(b.selected) - Number(a.selected) || Number(a.otherProject) - Number(b.otherProject));
  });

  /** The ticked requisitions with their lines — ticked lines first. */
  protected readonly groups = computed(() => {
    const options = new Map(this.options().map((o) => [o.id, o]));
    const picked = this.picked();
    return this.selectedIds().map((id) => {
      const lines = [...(this.linesByMr().get(id) ?? [])]
        .sort((a, b) => Number(picked.has(b.requisitionItemId)) - Number(picked.has(a.requisitionItemId)) || a.lineNumber - b.lineNumber);
      const selectable = lines.filter((l) => this.selectable(l));
      const on = selectable.filter((l) => picked.has(l.requisitionItemId)).length;
      return {
        id, mrNumber: options.get(id)?.mrNumber ?? lines[0]?.mrNumber ?? id, shortDescription: options.get(id)?.shortDescription ?? null,
        lines, loading: this.loadingIds().has(id), pickedCount: lines.filter((l) => picked.has(l.requisitionItemId)).length,
        all: selectable.length > 0 && on === selectable.length, some: on > 0 && on < selectable.length,
      };
    });
  });

  protected readonly pickedCount = computed(() => this.picked().size);

  ngOnInit(): void {
    this.selectedIds.set([...this.initialIds()]);
    this.picked.set(new Set(this.initialLineIds()));
    this.initiallyOn = new Set(this.initialLineIds());
    for (const id of this.initialIds()) void this.loadLines(id, false);
  }

  protected isLocked(o: { otherProject: boolean; fullyAllocated?: boolean; selected: boolean }): boolean {
    return !o.selected && (o.otherProject || !!o.fullyAllocated);
  }

  protected toggleMr(id: string, on: boolean): void {
    if (on) {
      if (this.selectedIds().includes(id)) return;
      this.selectedIds.update((ids) => [...ids, id]);
      void this.loadLines(id, true);
    } else {
      const lineIds = new Set((this.linesByMr().get(id) ?? []).map((l) => l.requisitionItemId));
      this.selectedIds.update((ids) => ids.filter((x) => x !== id));
      this.picked.update((s) => new Set([...s].filter((x) => !lineIds.has(x))));
      this.emit();
    }
  }

  /** A line can be quoted while it has a balance, or when it is already on the RFQ. */
  protected selectable(l: RfqSourceItem): boolean { return l.balance > 0 || this.initiallyOn.has(l.requisitionItemId); }
  protected isPicked(l: RfqSourceItem): boolean { return this.picked().has(l.requisitionItemId); }

  protected toggleLine(l: RfqSourceItem, on: boolean): void {
    if (!this.selectable(l)) return;
    this.picked.update((s) => {
      const next = new Set(s);
      if (on) next.add(l.requisitionItemId); else next.delete(l.requisitionItemId);
      return next;
    });
    this.emit();
  }

  /** All items of one requisition, or none. */
  protected toggleAllLines(mrId: string, on: boolean): void {
    const lines = (this.linesByMr().get(mrId) ?? []).filter((l) => this.selectable(l));
    this.picked.update((s) => {
      const next = new Set(s);
      for (const l of lines) { if (on) next.add(l.requisitionItemId); else next.delete(l.requisitionItemId); }
      return next;
    });
    this.emit();
  }

  protected onSearch(event: Event): void { this.search.set((event.target as HTMLInputElement).value); }

  private async loadLines(id: string, pickAll: boolean): Promise<void> {
    this.loadingIds.update((s) => new Set([...s, id]));
    this.error.set(null);
    try {
      const content = (await lastValueFrom(this.service.getRequisitionContent([id], this.rfqId()))).data;
      if (!this.selectedIds().includes(id)) return;
      const lines = content?.items ?? [];
      this.linesByMr.update((m) => new Map(m).set(id, lines));
      if (pickAll) this.picked.update((s) => new Set([...s, ...lines.filter((l) => l.balance > 0).map((l) => l.requisitionItemId)]));
    } catch (err) {
      this.error.set((err as HttpErrorResponse)?.error?.message ?? 'Unable to load the requisition lines.');
    } finally {
      this.loadingIds.update((s) => new Set([...s].filter((x) => x !== id)));
      this.emit();
    }
  }

  private emit(): void {
    const ids = this.selectedIds();
    const lines = ids.flatMap((id) => this.linesByMr().get(id) ?? []);
    this.selectionChange.emit({ requisitionIds: [...ids], lineIds: [...this.picked()], lines });
  }
}
