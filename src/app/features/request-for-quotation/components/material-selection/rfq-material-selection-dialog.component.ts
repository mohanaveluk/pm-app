import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { RfqMaterialOption } from '../../models/rfq.model';
import {
  EMPTY_MR_SELECTION, RfqExistingMaterial, RfqMaterialSelection, RfqMaterialSelectionData, RfqMaterialSourceTab, RfqMrSelection, RfqUploadSelection,
} from './material-selection.model';
import { RfqMrSourceComponent } from './mr-source/rfq-mr-source.component';
import { RfqMasterSourceComponent } from './master-source/rfq-master-source.component';
import { RfqPoSourceComponent } from './po-source/rfq-po-source.component';
import { RfqUploadSourceComponent } from './upload-source/rfq-upload-source.component';

const TABS: readonly RfqMaterialSourceTab[] = ['MATERIAL_REQUISITION', 'MATERIAL_MASTER', 'PURCHASE_ORDER', 'FILE_UPLOAD'];

/** One line of the "Selected" summary at the top of the popup. */
interface SelectedLine { key: string; source: string; code: string; description: string; detail: string }

/**
 * Select Materials: every material source side by side — several Material
 * Requisitions (all or some of their lines), the Material Master, Purchase
 * Orders (once available) and uploaded material lists. Nothing restricts the
 * buyer to one source; the selection from every tab is collected into the
 * RFQ's price schedule on Apply. What is selected is always listed on top.
 */
@Component({
  selector: 'app-rfq-material-selection-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule, MatDialogModule, MatIconModule, MatTabsModule, MatTooltipModule,
    RfqMrSourceComponent, RfqMasterSourceComponent, RfqPoSourceComponent, RfqUploadSourceComponent,
  ],
  templateUrl: './rfq-material-selection-dialog.component.html',
  styleUrl: './rfq-material-selection-dialog.component.scss',
})
export class RfqMaterialSelectionDialogComponent implements OnInit {
  protected readonly data = inject<RfqMaterialSelectionData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<RfqMaterialSelectionDialogComponent, RfqMaterialSelection | null>);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private confirming = false;

  protected readonly tabIndex = signal(Math.max(TABS.indexOf(this.data.tab ?? 'MATERIAL_REQUISITION'), 0));
  protected readonly requisitions = signal<RfqMrSelection>({
    ...EMPTY_MR_SELECTION, requisitionIds: [...this.data.requisitionIds], lineIds: [...this.data.includedLineIds],
  });
  /** Material Master lines: those already on the RFQ start selected. */
  protected readonly materials = signal<RfqMaterialOption[]>([...this.data.masterMaterials]);
  protected readonly uploads = signal<RfqUploadSelection[]>([]);
  /** Uploaded lines already on the RFQ that stay. */
  protected readonly keptUploadKeys = signal<string[]>(this.data.uploadLines.map((l) => l.key));
  /** Anything different from what the RFQ had when the popup opened (loading the lines is no change). */
  private readonly dirty = computed(() => {
    const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
    const r = this.requisitions();
    return !sameSet(r.requisitionIds, this.data.requisitionIds) || !sameSet(r.lineIds, this.data.includedLineIds)
      || !sameSet(this.materials().map((m) => m.materialId), this.data.masterMaterials.map((m) => m.materialId))
      || !sameSet(this.keptUploadKeys(), this.data.uploadLines.map((l) => l.key)) || this.uploads().length > 0;
  });

  /** The Material Master cannot repeat what is already on the RFQ, or what the ticked requisition lines bring. */
  protected readonly masterExisting = computed<RfqExistingMaterial[]>(() => {
    const picked = new Set(this.requisitions().lineIds);
    const fromMr = this.requisitions().lines
      .filter((l) => l.materialId && picked.has(l.requisitionItemId))
      .map((l) => ({ materialId: l.materialId!, source: 'MATERIAL_REQUISITION' as const }));
    // Material Master lines on the RFQ are ticked in that tab (not blocked); uploaded lines linked to a material are.
    return [...this.data.existing.filter((e) => e.source === 'FILE_UPLOAD'), ...fromMr];
  });

  protected readonly mrLineCount = computed(() => this.requisitions().lineIds.length);
  protected readonly uploadLineCount = computed(() => this.keptUploadKeys().length + this.uploads().reduce((n, u) => n + (u.pdf ? 1 : u.rows.length), 0));
  protected readonly total = computed(() => this.mrLineCount() + this.materials().length + this.uploadLineCount());

  /** Everything selected, from every source — shown above the tabs. */
  protected readonly selected = computed<SelectedLine[]>(() => {
    const picked = new Set(this.requisitions().lineIds);
    const mr = this.requisitions().lines.filter((l) => picked.has(l.requisitionItemId)).map((l) => ({
      key: `R:${l.requisitionItemId}`, source: l.mrNumber, code: l.itemCode, description: l.description, detail: `Line ${l.lineNumber}`,
    }));
    const master = this.materials().map((m) => ({
      key: `M:${m.materialId}`, source: 'Material Master', code: m.code, description: m.description, detail: m.uom ?? '',
    }));
    const kept = new Set(this.keptUploadKeys());
    const keptLines = this.data.uploadLines.filter((l) => kept.has(l.key)).map((l) => ({
      key: `K:${l.key}`, source: 'Upload File', code: l.itemCode ?? '', description: l.description, detail: l.quantity != null ? `${l.quantity} ${l.uom ?? ''}` : l.listName,
    }));
    const uploaded = this.uploads().flatMap((u) => (u.pdf
      ? [{ key: `P:${u.file.name}`, source: 'Upload File', code: '', description: `Quotation as per ${u.file.name}`, detail: 'Lump sum' }]
      : u.rows.map((r) => ({ key: `U:${u.file.name}:${r.row}`, source: 'Upload File', code: r.itemCode ?? '', description: r.description, detail: `${r.quantity} ${r.uom}` }))));
    return [...mr, ...master, ...keptLines, ...uploaded];
  });

  ngOnInit(): void {
    this.ref.disableClose = true;
    this.ref.backdropClick().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.cancel());
    this.ref.keydownEvents().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((e) => {
      if (e.key === 'Escape') { e.preventDefault(); void this.cancel(); }
    });
  }

  protected onRequisitions(s: RfqMrSelection): void { this.requisitions.set(s); }
  protected onMaterials(m: RfqMaterialOption[]): void { this.materials.set(m); }
  protected onUploads(u: RfqUploadSelection[]): void { this.uploads.set(u); }
  protected onKeptUploads(keys: string[]): void { this.keptUploadKeys.set(keys); }

  protected apply(): void {
    this.ref.close({ requisitions: this.requisitions(), materials: this.materials(), uploads: this.uploads(), keptUploadKeys: this.keptUploadKeys() });
  }

  protected async cancel(): Promise<void> {
    if (!this.dirty()) { this.ref.close(null); return; }
    if (this.confirming) return;
    this.confirming = true;
    try {
      const ok = await lastValueFrom(this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        width: '440px',
        data: {
          title: 'Discard the material selection?', message: 'Close without adding the selected materials to the RFQ?',
          confirmText: 'Discard and close', cancelText: 'Keep selecting', icon: 'warning', color: 'warn',
        },
      }).afterClosed(), { defaultValue: false });
      if (ok) this.ref.close(null);
    } finally {
      this.confirming = false;
    }
  }

}
