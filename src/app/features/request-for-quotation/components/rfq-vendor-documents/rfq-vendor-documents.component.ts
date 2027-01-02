import { ChangeDetectionStrategy, Component, computed, inject, input, model, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RfqService } from '../../services/rfq.service';
import { RfqDocument, formatBytes } from '../../models/rfq.model';

/** The issues of a vendor's documents: every one needs its own title (RFQ-DOC-001). */
export function vendorDocumentIssues(docs: RfqDocument[]): string[] {
  return docs.flatMap((d, i) => (d.documentName.trim() ? [] : [`Pre-qualification Documents: enter a title for document ${i + 1}${d.fileName ? ` (${d.fileName})` : ''}.`]));
}

/** A technical-document entry added with Add Document whose file is not chosen yet. */
interface PendingEntry { uid: number; description: string; uploading: boolean }

/**
 * A vendor's own documents on its quotation, kept apart from the buyer's RFQ
 * documents. Every document is its own entry; adding one never replaces another.
 * The buyer sees the list read-only.
 *
 * - `kind="documents"` (Vendor Documents): files are picked with Add Document and
 *   each needs a typed title.
 * - `kind="technical"` (Vendor Technical Documents): Add Document opens an entry
 *   with an optional short description and its own upload control.
 *
 * `rowFilter` limits the rows shown to part of the list (the rest is kept as is).
 */
@Component({
  selector: 'app-rfq-vendor-documents',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressSpinnerModule, MatTooltipModule],
  templateUrl: './rfq-vendor-documents.component.html',
  styleUrl: './rfq-vendor-documents.component.scss',
})
export class RfqVendorDocumentsComponent {
  private readonly service = inject(RfqService);
  private readonly snack = inject(MatSnackBar);

  readonly documents = model<RfqDocument[]>([]);
  readonly kind = input<'documents' | 'technical'>('documents');
  readonly editable = input(false);
  /** Show the missing-title errors (after a save attempt). */
  readonly attempted = input(false);
  readonly rowFilter = input<(d: RfqDocument) => boolean>(() => true);
  readonly emptyText = input('No documents uploaded yet.');

  protected readonly uploading = signal(0);
  protected readonly pending = signal<PendingEntry[]>([]);
  private nextUid = 1;
  protected readonly technical = computed(() => this.kind() === 'technical');
  protected readonly rows = computed(() => this.documents()
    .map((doc, index) => ({ doc, index }))
    .filter((r) => this.rowFilter()(r.doc)));
  protected readonly size = formatBytes;

  protected setTitle(index: number, value: string): void {
    this.documents.update((list) => list.map((d, i) => (i === index ? { ...d, documentName: value } : d)));
  }

  protected setDescription(index: number, value: string): void {
    // The name follows the description (the file name when there is none).
    this.documents.update((list) => list.map((d, i) => (i === index
      ? { ...d, shortDescription: value, documentName: value.trim() || d.fileName || 'Technical document' } : d)));
  }

  protected remove(index: number): void {
    this.documents.update((list) => list.filter((_, i) => i !== index));
  }

  protected missing(doc: RfqDocument): boolean {
    return !this.technical() && this.attempted() && !doc.documentName.trim();
  }

  // ── Vendor Documents: pick files, then type their titles ──

  /** Each file becomes a new entry with an empty title for the vendor to fill. */
  protected async onFiles(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    for (const file of files) {
      this.uploading.update((n) => n + 1);
      try {
        const doc = await this.upload(file, '');
        if (doc) this.documents.update((list) => [...list, doc]);
      } finally {
        this.uploading.update((n) => n - 1);
      }
    }
  }

  // ── Technical documents: an entry (optional description + its own upload) per document ──

  protected addEntry(): void {
    this.pending.update((list) => [...list, { uid: this.nextUid++, description: '', uploading: false }]);
  }

  protected setPendingDescription(uid: number, value: string): void {
    this.pending.update((list) => list.map((p) => (p.uid === uid ? { ...p, description: value } : p)));
  }

  protected dropEntry(uid: number): void {
    this.pending.update((list) => list.filter((p) => p.uid !== uid));
  }

  /** The chosen file is uploaded and the entry becomes a document (keeping its description). */
  protected async onEntryFile(entry: PendingEntry, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.pending.update((list) => list.map((p) => (p.uid === entry.uid ? { ...p, uploading: true } : p)));
    const description = this.pending().find((p) => p.uid === entry.uid)?.description.trim() ?? '';
    const doc = await this.upload(file, description || file.name, description || null);
    if (doc) {
      this.documents.update((list) => [...list, doc]);
      this.dropEntry(entry.uid);
    } else {
      this.pending.update((list) => list.map((p) => (p.uid === entry.uid ? { ...p, uploading: false } : p)));
    }
  }

  private async upload(file: File, documentName: string, shortDescription: string | null = null): Promise<RfqDocument | null> {
    try {
      const url = (await lastValueFrom(this.service.uploadDocument(file))).url;
      this.snack.open(`${file.name} uploaded — save or submit to keep it.`, 'OK', { duration: 3000 });
      return {
        section: this.technical() ? 'VENDOR_TECHNICAL' : 'VENDOR_QUALIFICATION', documentName, documentUrl: url, fileName: file.name,
        mimeType: file.type || null, fileSizeBytes: file.size, sourceRequisitionId: null, sourceDocumentId: null,
        sourceMrNumber: null, vendorDocumentId: null, ...(this.technical() ? { shortDescription } : {}),
      };
    } catch {
      this.snack.open(`Unable to upload ${file.name}.`, 'Close', { duration: 5000, panelClass: ['error-snackbar'] });
      return null;
    }
  }
}
