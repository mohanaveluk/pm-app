import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { lastValueFrom } from 'rxjs';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RfqService } from '../../services/rfq.service';
import { Rfq, fromIsoDay, toIsoDay, today } from '../../models/rfq.model';

export interface RfqExtendClosingDialogData {
  rfqId: string;
  rfqNumber: string;
  revisionNo: number;
  bidClosingDate: string | null;
}

/**
 * Extend Closing Date (BID-001): a later bid closing date and the reason. The
 * API keeps the old and new date, who and why, and emails every vendor.
 * Closes with the updated RFQ, or nothing when cancelled.
 */
@Component({
  selector: 'app-rfq-extend-closing-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatDialogModule, MatButtonModule, MatDatepickerModule, MatNativeDateModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './rfq-extend-closing-dialog.component.html',
})
export class RfqExtendClosingDialogComponent {
  protected readonly data = inject<RfqExtendClosingDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<RfqExtendClosingDialogComponent, Rfq | undefined>);
  private readonly service = inject(RfqService);

  protected readonly current = fromIsoDay(this.data.bidClosingDate);
  /** Later than the current date, and today or later. */
  protected readonly minDay = (() => {
    const t = fromIsoDay(today())!;
    if (!this.current) return t;
    const next = new Date(this.current);
    next.setDate(next.getDate() + 1);
    return next > t ? next : t;
  })();

  protected readonly date = signal<Date | null>(null);
  protected readonly reason = signal('');
  protected readonly attempted = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly dateError = computed(() => (this.date() ? null : 'Choose the new bid closing date'));
  protected readonly reasonError = computed(() => (this.reason().trim() ? null : 'Enter the reason for the extension'));

  protected setDate(value: Date | null): void { this.date.set(value); }
  protected setReason(event: Event): void { this.reason.set((event.target as HTMLTextAreaElement).value); }

  protected async save(): Promise<void> {
    this.attempted.set(true);
    if (this.dateError() || this.reasonError() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const res = await lastValueFrom(this.service.extendBidClosing(this.data.rfqId, {
        bidClosingDate: toIsoDay(this.date())!, reason: this.reason().trim(),
      }));
      this.ref.close(res.data);
    } catch (err) {
      const e = err as HttpErrorResponse;
      const m = e?.error?.message;
      this.error.set(Array.isArray(m) ? m.join(' ') : typeof m === 'string' && m ? m : 'Unable to extend the bid closing date.');
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void { this.ref.close(); }
}
