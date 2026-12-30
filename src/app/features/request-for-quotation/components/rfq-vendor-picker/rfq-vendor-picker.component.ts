import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RfqVendorOption } from '../../models/rfq.model';

/**
 * Choose the vendors an RFQ revision is sent to: a searchable table of the
 * active vendors (name, code, email, address), 10 per page, one checkbox per
 * vendor; the selection shows above it as removable chips. A vendor can be
 * selected only once. Read-only, it lists the selected vendors.
 */
@Component({
  selector: 'app-rfq-vendor-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule, MatTooltipModule],
  templateUrl: './rfq-vendor-picker.component.html',
  styleUrls: ['../rfq-grid.shared.scss', './rfq-vendor-picker.component.scss'],
})
export class RfqVendorPickerComponent {
  /** Every vendor that can be chosen. */
  readonly options = input<RfqVendorOption[]>([]);
  /** The chosen vendor ids, in order. */
  readonly selected = model<string[]>([]);
  readonly editable = input(true);
  /** Vendors that cannot be taken off (already sent the issued RFQ). */
  readonly locked = input<string[]>([]);
  protected readonly lockedSet = computed(() => new Set(this.locked()));
  readonly loading = input(false);
  /** Show the errors (the buyer tried to issue). */
  readonly attempted = input(false);
  readonly pageSize = input(10);

  protected readonly search = signal('');
  protected readonly page = signal(0);
  protected readonly onlySelected = signal(false);

  private readonly byId = computed(() => new Map(this.options().map((o) => [o.id, o])));
  protected readonly selectedSet = computed(() => new Set(this.selected()));

  /** The selected vendors (known ones first; unknown ids — e.g. no longer active — by id). */
  protected readonly selectedVendors = computed(() => this.selected().map((id) => this.byId().get(id) ?? {
    id, code: '', vendorName: 'Vendor no longer active', email: null, address: null,
  } as RfqVendorOption));

  protected readonly filtered = computed(() => {
    const term = this.search().trim().toLowerCase();
    const chosen = this.selectedSet();
    let list = this.options();
    if (this.onlySelected()) list = list.filter((o) => chosen.has(o.id));
    if (!term) return list;
    return list.filter((o) => `${o.vendorName} ${o.code} ${o.email ?? ''} ${o.address ?? ''}`.toLowerCase().includes(term));
  });

  protected readonly pageRows = computed(() => {
    const size = this.pageSize();
    const maxPage = Math.max(0, Math.ceil(this.filtered().length / size) - 1);
    const page = Math.min(this.page(), maxPage);
    return this.filtered().slice(page * size, page * size + size);
  });

  protected readonly allOnPageSelected = computed(() => {
    const rows = this.pageRows();
    return rows.length > 0 && rows.every((r) => this.selectedSet().has(r.id));
  });

  protected readonly someOnPageSelected = computed(() => {
    const rows = this.pageRows();
    return rows.some((r) => this.selectedSet().has(r.id)) && !this.allOnPageSelected();
  });

  protected readonly missingEmail = computed(() => this.selectedVendors().filter((v) => v.code && !v.email));

  protected onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    this.page.set(0);
  }

  protected onPage(event: PageEvent): void {
    this.page.set(event.pageIndex);
  }

  protected toggle(id: string, checked: boolean): void {
    const current = this.selected();
    if (checked && !current.includes(id)) this.selected.set([...current, id]);
    else if (!checked && !this.lockedSet().has(id)) this.selected.set(current.filter((x) => x !== id));
  }

  protected togglePage(checked: boolean): void {
    const ids = this.pageRows().map((r) => r.id);
    const current = this.selected();
    this.selected.set(checked
      ? [...current, ...ids.filter((id) => !current.includes(id))]
      : current.filter((id) => !ids.includes(id) || this.lockedSet().has(id)));
  }

  protected remove(id: string): void {
    if (this.lockedSet().has(id)) return;
    this.selected.set(this.selected().filter((x) => x !== id));
  }

  protected clear(): void {
    this.selected.set(this.selected().filter((id) => this.lockedSet().has(id)));
  }

  protected toggleOnlySelected(): void {
    this.onlySelected.update((v) => !v);
    this.page.set(0);
  }
}
