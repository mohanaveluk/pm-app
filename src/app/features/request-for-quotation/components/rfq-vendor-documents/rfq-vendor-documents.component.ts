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
  return docs.flatMap((d, i) => (d.documentName.trim() ? [] : [`Vendor Documents: enter a title for document ${i + 1}${d.fileName ? ` (${d.fileName})` : ''}.`]));
}

/**
 * Vendor Documents (RFQ-DOC-001): the vendor uploads any number of documents and
 * types a title for each. Every document is its own entry (title, file, upload
 * date); adding one never replaces another. The buyer sees the list read-only.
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
  readonly editable = input(false);
  /** Show the missing-title errors (after a save attempt). */
  readonly attempted = input(false);
  readonly rowFilter = input<(d: RfqDocument) => boolean>(() => true);
  readonly emptyText = input('No documents uploaded yet.');

  protected readonly uploading = signal(0);
  protected readonly rows = computed(() => this.documents()
    .map((doc, index) => ({ doc, index }))
    .filter((r) => this.rowFilter()(r.doc)));
  protected readonly size = formatBytes;

  protected setTitle(index: number, value: string): void {
    this.documents.update((list) => list.map((d, i) => (i === index ? { ...d, documentName: value } : d)));
  }

  protected remove(index: number): void {
    this.documents.update((list) => list.filter((_, i) => i !== index));
  }

  protected missing(doc: RfqDocument): boolean {
    return this.attempted() && !doc.documentName.trim();
  }

  /** Each file becomes a new entry with an empty title for the vendor to fill. */
  protected async onFiles(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    for (const file of files) {
      this.uploading.update((n) => n + 1);
      try {
        const url = (await lastValueFrom(this.service.uploadDocument(file))).url;
        this.documents.update((list) => [...list, {
          section: 'VENDOR_QUALIFICATION', documentName: '', documentUrl: url, fileName: file.name,
          mimeType: file.type || null, fileSizeBytes: file.size, sourceRequisitionId: null, sourceDocumentId: null,
          sourceMrNumber: null, vendorDocumentId: null,
        }]);
      } catch {
        this.snack.open(`Unable to upload ${file.name}.`, 'Close', { duration: 5000, panelClass: ['error-snackbar'] });
      } finally {
        this.uploading.update((n) => n - 1);
      }
    }
  }
}
