import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, debounceTime, distinctUntilChanged, lastValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RfqService } from '../../services/rfq.service';
import { RFQ_DUPLICATE_MATERIAL_MESSAGE, RfqItemSource, RfqMaterialOption } from '../../models/rfq.model';

/** A material already on the RFQ, and where it came from. */
export interface RfqMaterialPickerExisting {
  materialId: string;
  source: RfqItemSource;
}

export interface RfqMaterialPickerData {
  existing: RfqMaterialPickerExisting[];
}

/**
 * Picks materials straight from the Material Master for an RFQ price schedule:
 * a searchable (code, description, group, commodity, manufacturer), paged
 * table with multi-select. A material already on the RFQ cannot be picked
 * again — one brought in by a requisition says so. The selection survives
 * paging and searching. Closes with the picked materials. Once materials are
 * ticked, Esc / a click outside no longer close it: Cancel asks first.
 */
@Component({
  selector: 'app-rfq-material-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatCheckboxModule, MatDialogModule, MatIconModule, MatPaginatorModule, MatProgressSpinnerModule, MatTooltipModule],
  templateUrl: './rfq-material-picker.component.html',
  styleUrls: ['../rfq-grid.shared.scss', './rfq-material-picker.component.scss'],
})
export class RfqMaterialPickerComponent implements OnInit {
  private readonly service = inject(RfqService);
  private readonly ref = inject(MatDialogRef<RfqMaterialPickerComponent, RfqMaterialOption[]>);
  private readonly data = inject<RfqMaterialPickerData>(MAT_DIALOG_DATA);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private confirming = false;
  private readonly search$ = new Subject<string>();

  protected readonly pageSizes = [10, 25, 50];
  protected readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly limit = signal(10);
  protected readonly rows = signal<RfqMaterialOption[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Shown when a material already on the RFQ is ticked. */
  protected readonly alert = signal<string | null>(null);
  /** Picked materials, by id (kept across pages and searches). */
  protected readonly picked = signal<ReadonlyMap<string, RfqMaterialOption>>(new Map());

  private readonly existing = new Map(this.data.existing.map((e) => [e.materialId, e.source]));

  protected readonly pickedCount = computed(() => this.picked().size);
  protected readonly selectablePageRows = computed(() => this.rows().filter((r) => !this.existing.has(r.materialId)));
  protected readonly allPageSelected = computed(() => {
    const rows = this.selectablePageRows();
    return rows.length > 0 && rows.every((r) => this.picked().has(r.materialId));
  });
  protected readonly somePageSelected = computed(() =>
    !this.allPageSelected() && this.selectablePageRows().some((r) => this.picked().has(r.materialId)));

  ngOnInit(): void {
    this.guardClosing();
    this.search$.pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)).subscribe((term) => {
      this.search.set(term);
      this.page.set(1);
      void this.load();
    });
    void this.load();
  }

  protected onSearch(event: Event): void { this.search$.next((event.target as HTMLInputElement).value); }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.limit.set(e.pageSize);
    void this.load();
  }

  /** Where the material already is on the RFQ (null when it can be picked). */
  protected onRfq(materialId: string): RfqItemSource | null { return this.existing.get(materialId) ?? null; }

  protected isPicked(materialId: string): boolean { return this.picked().has(materialId); }

  protected toggle(row: RfqMaterialOption, checked: boolean): void {
    const already = this.onRfq(row.materialId);
    if (already) {
      this.alert.set(already === 'MATERIAL_REQUISITION' ? RFQ_DUPLICATE_MATERIAL_MESSAGE : `${row.code} is already on the RFQ price schedule.`);
      return;
    }
    this.alert.set(null);
    this.picked.update((m) => {
      const next = new Map(m);
      if (checked) next.set(row.materialId, row); else next.delete(row.materialId);
      return next;
    });
  }

  protected toggleAll(checked: boolean): void {
    this.alert.set(null);
    this.picked.update((m) => {
      const next = new Map(m);
      for (const r of this.selectablePageRows()) {
        if (checked) next.set(r.materialId, r); else next.delete(r.materialId);
      }
      return next;
    });
  }

  protected clearPicked(): void { this.picked.set(new Map()); }

  protected add(): void { this.ref.close([...this.picked().values()]); }

  /** Cancel / Esc / click outside: closes at once with nothing ticked, otherwise after confirming. */
  protected async cancel(): Promise<void> {
    const count = this.picked().size;
    if (!count) { this.ref.close([]); return; }
    if (this.confirming) return;
    this.confirming = true;
    try {
      const ok = await lastValueFrom(this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        width: '440px',
        data: {
          title: 'Discard the selected materials?',
          message: `You have selected ${count} material${count === 1 ? '' : 's'}. Close the dialog without adding ${count === 1 ? 'it' : 'them'}?`,
          confirmText: 'Discard and close', cancelText: 'Keep selecting', icon: 'warning', color: 'warn',
        },
      }).afterClosed(), { defaultValue: false });
      if (ok) this.ref.close([]);
    } finally {
      this.confirming = false;
    }
  }

  /** Esc and clicks outside go through cancel(), so a selection is never lost by accident. */
  private guardClosing(): void {
    this.ref.disableClose = true;
    this.ref.backdropClick().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.cancel());
    this.ref.keydownEvents().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((e) => {
      if (e.key === 'Escape') { e.preventDefault(); void this.cancel(); }
    });
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = (await lastValueFrom(this.service.getMaterialOptions(this.search(), this.page(), this.limit()))).data;
      this.rows.set(res?.items ?? []);
      this.total.set(res?.total ?? 0);
    } catch (err) {
      const e = err as HttpErrorResponse;
      this.error.set(e?.error?.message ?? 'Unable to load the Material Master.');
      this.rows.set([]);
      this.total.set(0);
    } finally {
      this.loading.set(false);
    }
  }
}
