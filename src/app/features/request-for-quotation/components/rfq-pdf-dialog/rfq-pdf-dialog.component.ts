import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatRadioModule } from '@angular/material/radio';
import { lastValueFrom } from 'rxjs';
import { RfqPdfContent } from '../../services/rfq.service';

export interface RfqPdfDialogData {
  rfqNumber: string;
  revisionNo: number;
  /** A vendor copy: whose quotation the "Vendor Quotation Only" option holds. */
  vendorName?: string | null;
}

/**
 * Download PDF: the whole RFQ, or the vendor quotation only. Same choice for
 * every role; what goes into the file (and what a vendor may see) is decided by the API.
 */
@Component({
  selector: 'app-rfq-pdf-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatRadioModule],
  templateUrl: './rfq-pdf-dialog.component.html',
  styleUrl: './rfq-pdf-dialog.component.scss',
})
export class RfqPdfDialogComponent {
  protected readonly data = inject<RfqPdfDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<RfqPdfDialogComponent, RfqPdfContent | undefined>);

  protected readonly content = signal<RfqPdfContent>('full');

  /** Opens the dialog; resolves with the choice, or null when cancelled. */
  static async choose(dialog: MatDialog, data: RfqPdfDialogData): Promise<RfqPdfContent | null> {
    const ref = dialog.open<RfqPdfDialogComponent, RfqPdfDialogData, RfqPdfContent | undefined>(RfqPdfDialogComponent, {
      data, width: '520px', maxWidth: '95vw', autoFocus: 'first-tabbable',
    });
    return (await lastValueFrom(ref.afterClosed())) ?? null;
  }

  protected pick(value: RfqPdfContent): void { this.content.set(value); }
  protected cancel(): void { this.ref.close(); }
  protected download(): void { this.ref.close(this.content()); }
}
