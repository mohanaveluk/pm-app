import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { BidOpeningService } from '../../services/bid-opening.service';
import { BidOpeningDetail, bidOpeningError, rfqLabel } from '../../models/bid-opening.model';

export interface AuthorizeDialogData {
  detail: BidOpeningDetail;
  /** The vendor submissions to open (rfq_vendors ids): the user's choice, or the opening in progress's. */
  vendorIds: string[];
}
export type AuthorizeDialogResult = BidOpeningDetail | undefined;

/**
 * Authorize a sealed-bid opening of the chosen vendor submissions with the
 * user's own sign-in password. The server checks everything (validation,
 * eligibility, closing date, lockout, the vendor choice, quorum); the
 * authorization that completes the quorum opens the bids.
 */
@Component({
  selector: 'app-authorize-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatIconModule, MatProgressBarModule],
  template: `
    <h2 mat-dialog-title class="ad-title"><mat-icon>verified_user</mat-icon> Authorize Bid Opening</h2>
    @if (busy()) { <mat-progress-bar mode="indeterminate" /> }
    <mat-dialog-content class="ad-content">
      <p><strong>{{ label }}</strong> — {{ data.detail.projectCode }} {{ data.detail.projectName }}</p>
      <p class="ad-sub">Vendor submissions to open ({{ vendors.length }} of {{ data.detail.submissions.length }}):</p>
      <ul class="ad-vendors">
        @for (v of vendors; track v.rfqVendorId) { <li><mat-icon>storefront</mat-icon> {{ v.vendorName }}</li> }
      </ul>
      @if (leftOut) {
        <p class="ad-warn"><mat-icon>lock</mat-icon>
          {{ leftOut }} submission{{ leftOut === 1 ? '' : 's' }} will stay sealed on this revision — they cannot be opened later; their prices come back only through a new revision of the RFQ.</p>
      }
      <p class="ad-progress">
        {{ data.detail.authorizedCount }} of {{ data.detail.requiredCount }} authorizations so far.
        @if (completes) { <strong>Your authorization completes the quorum — the bids open immediately.</strong> }
      </p>
      <mat-form-field appearance="outline" class="ad-field">
        <mat-label>Your sign-in password</mat-label>
        <input matInput [type]="show() ? 'text' : 'password'" [formControl]="password" autocomplete="current-password" (keydown.enter)="submit()" />
        <button mat-icon-button matSuffix type="button" (click)="show.set(!show())" [attr.aria-label]="show() ? 'Hide password' : 'Show password'">
          <mat-icon>{{ show() ? 'visibility_off' : 'visibility' }}</mat-icon>
        </button>
        <mat-hint>The password you sign in to this application with.</mat-hint>
        @if (password.touched && password.invalid) { <mat-error>Enter your password</mat-error> }
      </mat-form-field>
      @if (error()) { <p class="ad-error" role="alert"><mat-icon>error_outline</mat-icon> <span>{{ error() }}</span></p> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close [disabled]="busy()">Cancel</button>
      <button mat-flat-button color="primary" type="button" (click)="submit()" [disabled]="busy()">Authorize</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .ad-title { display: flex; align-items: center; gap: 8px; }
    .ad-content { min-width: min(460px, 80vw); }
    .ad-sub { margin: 8px 0 4px; font-weight: 600; }
    .ad-vendors { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 2px; }
    .ad-vendors li { display: flex; align-items: center; gap: 6px; }
    .ad-vendors mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--text-secondary, #6b7280); }
    .ad-warn { display: flex; align-items: flex-start; gap: 6px; color: #8a6d1d; background: #fff8e1; border-radius: 6px; padding: 6px 10px; font-size: 0.85rem; }
    .ad-warn mat-icon { font-size: 18px; width: 18px; height: 18px; flex: none; }
    .ad-progress { color: var(--text-secondary, #6b7280); }
    .ad-field { width: 100%; margin-top: 4px; }
    .ad-error { display: flex; align-items: center; gap: 6px; color: var(--error, #c62828); margin: 8px 0 0;   
      mat-icon { background-repeat: no-repeat;  display: inline-block; fill: currentColor; flex: 0 0 24px;    width: 24px;    height: 24px;    font-size: 24px;    line-height: 24px;  }}
  `],
})
export class AuthorizeDialogComponent {
  protected readonly data = inject<AuthorizeDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<AuthorizeDialogComponent, AuthorizeDialogResult>);
  private readonly api = inject(BidOpeningService);

  protected readonly label = rfqLabel(this.data.detail);
  protected readonly vendors = this.data.detail.submissions.filter((s) => this.data.vendorIds.includes(s.rfqVendorId));
  protected readonly leftOut = this.data.detail.submissions.length - this.vendors.length;
  protected readonly completes = this.data.detail.authorizedCount + 1 >= this.data.detail.requiredCount;
  protected readonly password = inject(FormBuilder).nonNullable.control('', Validators.required);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly show = signal(false);

  protected async submit(): Promise<void> {
    this.password.markAsTouched();
    if (this.password.invalid || this.busy()) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.authorize(this.data.detail.rfqId, this.password.value, this.data.vendorIds));
      this.password.reset('');
      this.ref.close(res.data);
    } catch (err) {
      this.password.reset('');
      this.error.set(bidOpeningError(err, 'The authorization could not be recorded.'));
    } finally {
      this.busy.set(false);
    }
  }
}
