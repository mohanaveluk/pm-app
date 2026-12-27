import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BidOpeningService } from '../../services/bid-opening.service';
import { bidOpeningError } from '../../models/bid-opening.model';

type Step = 'send' | 'verify';

/**
 * Validate User — done once: a 6-digit code goes to the signed-in user's own
 * email and is verified. After that the user authorizes bid openings with
 * their normal sign-in password (no separate bid-opening password).
 */
@Component({
  selector: 'app-validate-user-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatIconModule, MatProgressBarModule],
  template: `
    <h2 mat-dialog-title class="vud-title"><mat-icon>how_to_reg</mat-icon> Validate User</h2>
    @if (busy()) { <mat-progress-bar mode="indeterminate" /> }
    <mat-dialog-content class="vud-content">
      <ol class="vud-steps" aria-label="Steps">
        <li [class.is-active]="step() === 'send'" [class.is-done]="step() !== 'send'">Send code</li>
        <li [class.is-active]="step() === 'verify'">Verify code</li>
      </ol>

      @switch (step()) {
        @case ('send') {
          <p>Validate your account once before you authorize your first bid opening.</p>
          <p>We will email a 6-digit verification code to your account's email address (it expires in 10 minutes).
            After that, you authorize bid openings with <strong>your normal sign-in password</strong> — no extra password to set.</p>
        }
        @case ('verify') {
          <p>Enter the code sent to <strong>{{ sentTo() }}</strong>.</p>
          <mat-form-field appearance="outline" class="vud-field">
            <mat-label>Verification code</mat-label>
            <input matInput [formControl]="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" (keydown.enter)="verify()" />
            @if (code.touched && code.invalid) { <mat-error>Enter the 6-digit code</mat-error> }
          </mat-form-field>
          <button mat-button type="button" (click)="send()" [disabled]="busy() || resendIn() > 0">
            <mat-icon>refresh</mat-icon> {{ resendIn() > 0 ? 'Resend in ' + resendIn() + ' s' : 'Resend code' }}
          </button>
        }
      }
      @if (error()) { <p class="vud-error" role="alert"><mat-icon>error_outline</mat-icon> {{ error() }}</p> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close [disabled]="busy()">Cancel</button>
      @switch (step()) {
        @case ('send') { <button mat-flat-button color="primary" type="button" (click)="send()" [disabled]="busy()">Send code</button> }
        @case ('verify') { <button mat-flat-button color="primary" type="button" (click)="verify()" [disabled]="busy()">Validate</button> }
      }
    </mat-dialog-actions>
  `,
  styles: [`
    .vud-title { display: flex; align-items: center; gap: 8px; }
    .vud-content { min-width: min(460px, 80vw); }
    .vud-steps { display: flex; gap: 8px; padding: 0; margin: 0 0 16px; list-style: none; counter-reset: s; flex-wrap: wrap; }
    .vud-steps li { counter-increment: s; font-size: 0.8rem; color: var(--text-secondary, #6b7280); padding: 4px 10px; border-radius: 999px; background: var(--body-bg, #f4f6f9); }
    .vud-steps li::before { content: counter(s) '. '; }
    .vud-steps li.is-active { background: var(--accent-soft, #e3f2fd); color: var(--accent-strong, #0d47a1); font-weight: 600; }
    .vud-steps li.is-done { color: var(--success, #2e7d32); }
    .vud-field { width: 100%; margin-top: 16px;}
    .vud-error { display: flex; align-items: center; gap: 6px; color: var(--error, #c62828); margin: 8px 0 0; }
  `],
})
export class ValidateUserDialogComponent {
  private readonly ref = inject(MatDialogRef<ValidateUserDialogComponent, boolean>);
  private readonly api = inject(BidOpeningService);
  private readonly snack = inject(MatSnackBar);

  protected readonly step = signal<Step>('send');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sentTo = signal('');
  protected readonly resendIn = signal(0);
  protected readonly code = inject(FormBuilder).nonNullable.control('', [Validators.required, Validators.pattern(/^\d{6}$/)]);

  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopTimer());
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
    if (this.code.invalid || this.busy()) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.verifyOtp(this.code.value));
      this.snack.open('You are validated — authorize bid openings with your sign-in password.', 'Close', { duration: 5000 });
      this.ref.close(true);
    } catch (err) {
      this.error.set(bidOpeningError(err, 'The code could not be verified.'));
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
