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

export interface AuthorizeDialogData { detail: BidOpeningDetail }
/** The updated detail, or 'forgot' when the user chose to reset the password. */
export type AuthorizeDialogResult = BidOpeningDetail | 'forgot' | undefined;

/**
 * Authorize a sealed-bid opening with the Bid Opening Authorization Password.
 * The server checks everything (eligibility, closing date, lockout, quorum);
 * the authorization that completes the quorum releases the prices.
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
      <p class="ad-progress">
        {{ data.detail.authorizedCount }} of {{ data.detail.requiredCount }} authorizations so far.
        @if (completes) { <strong>Your authorization completes the quorum — the prices will be released immediately.</strong> }
      </p>
      <mat-form-field appearance="outline" class="ad-field">
        <mat-label>Bid Opening Authorization Password</mat-label>
        <input matInput [type]="show() ? 'text' : 'password'" [formControl]="password" autocomplete="off" (keydown.enter)="submit()" />
        <button mat-icon-button matSuffix type="button" (click)="show.set(!show())" [attr.aria-label]="show() ? 'Hide password' : 'Show password'">
          <mat-icon>{{ show() ? 'visibility_off' : 'visibility' }}</mat-icon>
        </button>
        <mat-hint>Not your sign-in password.</mat-hint>
        @if (password.touched && password.invalid) { <mat-error>Enter your Bid Opening Authorization Password</mat-error> }
      </mat-form-field>
      @if (error()) { <p class="ad-error" role="alert"><mat-icon>error_outline</mat-icon> {{ error() }}</p> }
      <button mat-button type="button" class="ad-forgot" (click)="forgot()" [disabled]="busy()">Forgot Bid Opening Password?</button>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close [disabled]="busy()">Cancel</button>
      <button mat-flat-button color="primary" type="button" (click)="submit()" [disabled]="busy()">Authorize</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .ad-title { display: flex; align-items: center; gap: 8px; }
    .ad-content { min-width: min(440px, 80vw); }
    .ad-progress { color: var(--text-secondary, #6b7280); }
    .ad-field { width: 100%; margin-top: 4px; }
    .ad-error { display: flex; align-items: center; gap: 6px; color: var(--error, #c62828); margin: 8px 0 0; }
    .ad-forgot { margin-top: 4px; padding-left: 0; }
  `],
})
export class AuthorizeDialogComponent {
  protected readonly data = inject<AuthorizeDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<AuthorizeDialogComponent, AuthorizeDialogResult>);
  private readonly api = inject(BidOpeningService);

  protected readonly label = rfqLabel(this.data.detail);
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
      const res = await firstValueFrom(this.api.authorize(this.data.detail.rfqId, this.password.value));
      this.password.reset('');
      this.ref.close(res.data);
    } catch (err) {
      this.password.reset('');
      this.error.set(bidOpeningError(err, 'The authorization could not be recorded.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected forgot(): void {
    this.password.reset('');
    this.ref.close('forgot');
  }
}
