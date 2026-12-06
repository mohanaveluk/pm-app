import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService } from '../../../services/auth.service';
import { AuthorizedUserSecurityService } from '../authorized-user-security.service';
import { apiMessage } from '../authorized-user-security.model';

/**
 * Forgot password — always answers the same way, so it never reveals whether an account exists.
 *   /auth/forgot-password             — staff and external user accounts (route data audience: 'staff')
 *   /authorized-user/forgot-password  — external authorized bid openers
 */
@Component({
  selector: 'app-authorized-user-forgot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatIconModule, MatProgressSpinnerModule],
  template: `
    <div class="au-page">
      <section class="au-card">
        @if (sentMessage()) {
          <div class="au-icon au-icon--ok"><mat-icon>mark_email_read</mat-icon></div>
          <h1>Check your email</h1>
          <p class="au-lead">{{ sentMessage() }} The link expires in 30 minutes and works once.</p>
          <a mat-flat-button color="primary" class="au-submit" routerLink="/auth/login">Back to sign in</a>
        } @else {
          <div class="au-icon"><mat-icon>lock_reset</mat-icon></div>
          <h1>Forgot your password?</h1>
          @if (audience === 'staff') {
            <p class="au-lead">Enter the email of your account and we will send you a link to choose a new password.</p>
          } @else {
            <p class="au-lead">For authorized bid openers outside the organization. Enter the email you were invited with and we will send a reset link.</p>
          }
          @if (error()) { <div class="au-error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></div> }
          <form [formGroup]="emailForm" (ngSubmit)="submit()" novalidate>
            <mat-form-field appearance="outline" class="au-field">
              <mat-label>Email</mat-label>
              <input matInput type="email" [formControl]="email" autocomplete="email" maxlength="255" />
              @if (email.invalid && email.touched) { <mat-error>Enter a valid email address</mat-error> }
            </mat-form-field>
            <button mat-flat-button color="primary" class="au-submit" type="submit" [disabled]="submitting()">
              @if (submitting()) { <mat-spinner diameter="18" /> } @else { Send reset link }
            </button>
          </form>
          <div class="au-links">
            <a routerLink="/auth/login">Back to sign in</a>
            @if (audience === 'staff') { <a routerLink="/authorized-user/forgot-password">Authorized bid opener?</a> }
            @else { <a routerLink="/auth/forgot-password">Staff or vendor account?</a> }
          </div>
        }
      </section>
    </div>
  `,
  styleUrl: './public-card.scss',
})
export class AuthorizedUserForgotComponent {
  private readonly api = inject(AuthorizedUserSecurityService);
  private readonly auth = inject(AuthService);
  protected readonly audience: 'staff' | 'authorized' = inject(ActivatedRoute).snapshot.data['audience'] === 'staff' ? 'staff' : 'authorized';
  protected readonly email = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(255)] });
  protected readonly emailForm = new FormGroup({ email: this.email });
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sentMessage = signal<string | null>(null);

  async submit(): Promise<void> {
    this.email.setValue(this.email.value.trim());
    this.email.markAsTouched();
    if (this.email.invalid || this.submitting()) return;
    this.submitting.set(true);
    this.error.set(null);
    try {
      const r = this.audience === 'staff' ? await this.auth.requestPasswordReset(this.email.value) : await this.api.forgotPassword(this.email.value);
      this.sentMessage.set(r.message);
    } catch (e) {
      this.error.set(apiMessage(e, 'Unable to send the reset link right now. Please try again.'));
    } finally {
      this.submitting.set(false);
    }
  }
}
