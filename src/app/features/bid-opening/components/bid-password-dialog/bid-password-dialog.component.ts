import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BidOpeningService } from '../../services/bid-opening.service';
import { BID_PASSWORD_PATTERN, BID_PASSWORD_RULE, bidOpeningError } from '../../models/bid-opening.model';

export interface BidPasswordDialogData {
  /** true: set for the first time; false: forgot / reset. */
  firstTime: boolean;
}

type Step = 'send' | 'verify' | 'set';

/**
 * Set or reset the Bid Opening Authorization Password: a 6-digit code goes to
 * the signed-in user's own email → verify it → choose the new password.
 * Nothing is kept in the browser beyond the dialog (the ticket lives in memory
 * only for the last step).
 */
@Component({
  selector: 'app-bid-password-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatIconModule, MatProgressBarModule],
  template: `
    <h2 mat-dialog-title class="bpd-title">
      <mat-icon>key</mat-icon>
      {{ data.firstTime ? 'Set Bid Opening Authorization Password' : 'Reset Bid Opening Authorization Password' }}
    </h2>
    @if (busy()) { <mat-progress-bar mode="indeterminate" /> }
    <mat-dialog-content class="bpd-content">
      <ol class="bpd-steps" aria-label="Steps">
        <li [class.is-active]="step() === 'send'" [class.is-done]="step() !== 'send'">Send code</li>
        <li [class.is-active]="step() === 'verify'" [class.is-done]="step() === 'set'">Verify code</li>
        <li [class.is-active]="step() === 'set'">New password</li>
      </ol>

      @switch (step()) {
        @case ('send') {
          <p>This password is separate from your sign-in password. You use it only to authorize the opening of sealed bids.</p>
          <p>We will email a 6-digit verification code to your account's email address. The code expires in 10 minutes.</p>
        }
        @case ('verify') {
          <p>Enter the code sent to <strong>{{ sentTo() }}</strong>.</p>
          <mat-form-field appearance="outline" class="bpd-field">
            <mat-label>Verification code</mat-label>
            <input matInput [formControl]="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" (keydown.enter)="verify()" />
            @if (code.touched && code.invalid) { <mat-error>Enter the 6-digit code</mat-error> }
          </mat-form-field>
          <button mat-button type="button" (click)="send()" [disabled]="busy() || resendIn() > 0">
            <mat-icon>refresh</mat-icon> {{ resendIn() > 0 ? 'Resend in ' + resendIn() + ' s' : 'Resend code' }}
          </button>
        }
        @case ('set') {
          <form [formGroup]="form" (ngSubmit)="save()" class="bpd-form">
            <mat-form-field appearance="outline" class="bpd-field">
              <mat-label>New Bid Opening Authorization Password</mat-label>
              <input matInput [type]="show() ? 'text' : 'password'" formControlName="password" autocomplete="new-password" />
              <button mat-icon-button matSuffix type="button" (click)="show.set(!show())" [attr.aria-label]="show() ? 'Hide password' : 'Show password'">
                <mat-icon>{{ show() ? 'visibility_off' : 'visibility' }}</mat-icon>
              </button>
              @if (form.controls.password.touched && form.controls.password.invalid) { <mat-error>{{ rule }}</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="bpd-field">
              <mat-label>Confirm password</mat-label>
              <input matInput [type]="show() ? 'text' : 'password'" formControlName="confirm" autocomplete="new-password" />
              @if (form.controls.confirm.touched && mismatch()) { <mat-error>The passwords do not match</mat-error> }
            </mat-form-field>
            <p class="bpd-hint">{{ rule }}</p>
          </form>
        }
      }
      @if (error()) { <p class="bpd-error" role="alert"><mat-icon>error_outline</mat-icon> {{ error() }}</p> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close [disabled]="busy()">Cancel</button>
      @switch (step()) {
        @case ('send') { <button mat-flat-button color="primary" type="button" (click)="send()" [disabled]="busy()">Send code</button> }
        @case ('verify') { <button mat-flat-button color="primary" type="button" (click)="verify()" [disabled]="busy()">Verify</button> }
        @case ('set') { <button mat-flat-button color="primary" type="button" (click)="save()" [disabled]="busy()">Save password</button> }
      }
    </mat-dialog-actions>
  `,
  styles: [`
    .bpd-title { display: flex; align-items: center; gap: 8px; }
    .bpd-content { min-width: min(460px, 80vw); }
    .bpd-steps { display: flex; gap: 8px; padding: 0; margin: 0 0 16px; list-style: none; counter-reset: s; flex-wrap: wrap; }
    .bpd-steps li { counter-increment: s; font-size: 0.8rem; color: var(--text-secondary, #6b7280); padding: 4px 10px; border-radius: 999px; background: var(--body-bg, #f4f6f9); }
    .bpd-steps li::before { content: counter(s) '. '; }
    .bpd-steps li.is-active { background: var(--accent-soft, #e3f2fd); color: var(--accent-strong, #0d47a1); font-weight: 600; }
    .bpd-steps li.is-done { color: var(--success, #2e7d32); }
    .bpd-field { width: 100%; }
    .bpd-form { display: flex; flex-direction: column; }
    .bpd-hint { font-size: 0.8rem; color: var(--text-secondary, #6b7280); margin: 0; }
    .bpd-error { display: flex; align-items: center; gap: 6px; color: var(--error, #c62828); margin: 8px 0 0; }
  `],
})
export class BidPasswordDialogComponent {
  protected readonly data = inject<BidPasswordDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<BidPasswordDialogComponent, boolean>);
  private readonly api = inject(BidOpeningService);
  private readonly snack = inject(MatSnackBar);
  private readonly fb = inject(FormBuilder);

  protected readonly rule = BID_PASSWORD_RULE;
  protected readonly step = signal<Step>('send');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sentTo = signal('');
  protected readonly resendIn = signal(0);
  protected readonly show = signal(false);
  protected readonly mismatch = signal(false);

  protected readonly code = this.fb.nonNullable.control('', [Validators.required, Validators.pattern(/^\d{6}$/)]);
  protected readonly form = this.fb.nonNullable.group({
    password: ['', [Validators.required, Validators.pattern(BID_PASSWORD_PATTERN)]],
    confirm: ['', Validators.required],
  });

  private ticket: string | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.stopTimer(); this.ticket = null; });
  }

  protected async send(): Promise<void> {
    this.error.set(null);
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.requestOtp());
      this.sentTo.set(res.data.maskedEmail);
      this.startTimer(res.data.resendAfterSeconds);
      this.code.reset('');
      this.step.set('verify');
    } catch (err) {
      this.error.set(bidOpeningError(err, 'The code could not be sent.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async verify(): Promise<void> {
    this.code.markAsTouched();
    if (this.code.invalid) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.verifyOtp(this.code.value));
      this.ticket = res.data.resetTicket;
      this.step.set('set');
    } catch (err) {
      this.error.set(bidOpeningError(err, 'The code could not be verified.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async save(): Promise<void> {
    this.form.markAllAsTouched();
    const { password, confirm } = this.form.getRawValue();
    this.mismatch.set(password !== confirm);
    if (this.form.invalid || this.mismatch() || !this.ticket) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.setPassword(this.ticket, password));
      this.ticket = null;
      this.form.reset();
      this.snack.open('Bid Opening Authorization Password saved', 'Close', { duration: 4000 });
      this.ref.close(true);
    } catch (err) {
      this.error.set(bidOpeningError(err, 'The password could not be saved.'));
    } finally {
      this.busy.set(false);
    }
  }

  private startTimer(seconds: number): void {
    this.stopTimer();
    this.resendIn.set(seconds);
    this.timer = setInterval(() => {
      const next = this.resendIn() - 1;
      this.resendIn.set(Math.max(next, 0));
      if (next <= 0) this.stopTimer();
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
