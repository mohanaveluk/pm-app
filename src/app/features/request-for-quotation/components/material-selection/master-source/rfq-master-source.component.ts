import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, debounceTime, distinctUntilChanged, lastValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RFQ_DUPLICATE_MATERIAL_MESSAGE, RfqItemSource, RfqMaterialOption } from '../../../models/rfq.model';
import { RfqService } from '../../../services/rfq.service';
import { RfqExistingMaterial } from '../material-selection.model';

/**
 * Material Master source: a searchable (code, description, group, commodity,
 * manufacturer), paged list of active materials with multi-select. Picked
 * materials are listed first and survive paging and searching. A material
 * already on the RFQ (or ticked in the Material Requisitions tab) cannot be
 * picked again.
 */
@Component({
  selector: 'app-rfq-master-source',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatCheckboxModule, MatIconModule, MatPaginatorModule, MatProgressSpinnerModule, MatTooltipModule],
  templateUrl: './rfq-master-source.component.html',
  styleUrls: ['../material-selection.shared.scss'],
})
export class RfqMasterSourceComponent implements OnInit {
  private readonly service = inject(RfqService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly search$ = new Subject<string>();

  /** Materials already on the RFQ, or brought by the requisition lines ticked in the popup. */
  readonly existing = input<RfqExistingMaterial[]>([]);
  /** Material Master lines already on the RFQ: they start ticked (untick to remove them). */
  readonly initialPicked = input<RfqMaterialOption[]>([]);
  readonly selectionChange = output<RfqMaterialOption[]>();

  protected readonly pageSizes = [10, 25, 50];
  protected readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly limit = signal(10);
  protected readonly rows = signal<RfqMaterialOption[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly alert = signal<string | null>(null);
  /** Picked materials, by id, in the order they were picked. */
  protected readonly picked = signal<ReadonlyMap<string, RfqMaterialOption>>(new Map());

  private readonly existingById = computed(() => new Map(this.existing().map((e) => [e.materialId, e.source])));

  protected readonly pickedList = computed(() => [...this.picked().values()]);
  /** The page without the picked materials (they are listed above it). */
  protected readonly pageRows = computed(() => this.rows().filter((r) => !this.picked().has(r.materialId)));
  protected readonly selectablePageRows = computed(() => this.pageRows().filter((r) => !this.existingById().has(r.materialId)));

  ngOnInit(): void {
    this.picked.set(new Map(this.initialPicked().map((m) => [m.materialId, m])));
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
  protected onRfq(materialId: string): RfqItemSource | null { return this.existingById().get(materialId) ?? null; }
  protected isPicked(materialId: string): boolean { return this.picked().has(materialId); }

  protected toggle(row: RfqMaterialOption, checked: boolean): void {
    const already = this.onRfq(row.materialId);
    if (already && checked) {
      this.alert.set(already === 'MATERIAL_REQUISITION' ? `${row.code}: ${RFQ_DUPLICATE_MATERIAL_MESSAGE}` : `${row.code} is already on the RFQ price schedule.`);
      return;
    }
    this.alert.set(null);
    this.picked.update((m) => {
      const next = new Map(m);
      if (checked) next.set(row.materialId, row); else next.delete(row.materialId);
      return next;
    });
    this.selectionChange.emit(this.pickedList());
  }

  protected addPage(): void {
    this.alert.set(null);
    this.picked.update((m) => {
      const next = new Map(m);
      for (const r of this.selectablePageRows()) next.set(r.materialId, r);
      return next;
    });
    this.selectionChange.emit(this.pickedList());
  }

  protected clearPicked(): void {
    this.picked.set(new Map());
    this.selectionChange.emit([]);
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = (await lastValueFrom(this.service.getMaterialOptions(this.search(), this.page(), this.limit()))).data;
      this.rows.set(res?.items ?? []);
      this.total.set(res?.total ?? 0);
    } catch (err) {
      this.error.set((err as HttpErrorResponse)?.error?.message ?? 'Unable to load the Material Master.');
      this.rows.set([]);
      this.total.set(0);
    } finally {
      this.loading.set(false);
    }
  }
}
