import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../../services/auth.service';
import { AuthorizedUserSecurityService } from '../authorized-user-security.service';
import { AuthorizedUserProfile, apiMessage } from '../authorized-user-security.model';
import { PasswordFieldsComponent, newPasswordForm } from '../password-fields/password-fields.component';

const STATUS_LABELS: Record<AuthorizedUserProfile['accountStatus'], string> = {
  ACTIVE: 'Active', INACTIVE: 'Inactive', PENDING_ACTIVATION: 'Pending activation', LOCKED: 'Temporarily locked',
};

/**
 * /authorized-user/security — an external authorized bid opener's own account: read-only details and password change.
 * Shows nothing about projects or RFQs. Changing the password signs every session out (the API revokes refresh tokens),
 * so the user is sent to sign in again.
 */
@Component({
  selector: 'app-authorized-user-security',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatIconModule, MatProgressSpinnerModule, PasswordFieldsComponent],
  templateUrl: './authorized-user-security.component.html',
  styleUrl: './authorized-user-security.component.scss',
})
export class AuthorizedUserSecurityComponent implements OnInit {
  private readonly api = inject(AuthorizedUserSecurityService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  protected readonly statusLabels = STATUS_LABELS;
  protected readonly profile = signal<AuthorizedUserProfile | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly submitting = signal(false);
  protected readonly showCurrent = signal(false);
  protected readonly current = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(128)] });
  protected readonly form = newPasswordForm();
  protected readonly pwForm = new FormGroup({ current: this.current, next: this.form });

  async ngOnInit(): Promise<void> {
    try {
      this.profile.set(await this.api.profile());
    } catch (e) {
      this.loadError.set(apiMessage(e, 'Unable to load your account.'));
    }
  }

  async changePassword(): Promise<void> {
    this.current.markAsTouched();
    this.form.markAllAsTouched();
    if (this.current.invalid || this.form.invalid || this.submitting()) return;
    const { password, confirmPassword } = this.form.getRawValue();
    if (password === this.current.value) { this.error.set('Choose a password different from the current one.'); return; }
    this.submitting.set(true);
    this.error.set(null);
    try {
      await this.api.changePassword(this.current.value, password, confirmPassword);
      this.current.reset();
      this.form.reset();
      this.snack.open('Password changed. Please sign in again with your new password.', 'OK', { duration: 6000 });
      this.auth.clearLocalState();
      void this.router.navigate(['/auth/login']);
    } catch (e) {
      this.error.set(apiMessage(e, 'Unable to change the password. Please try again.'));
    } finally {
      this.submitting.set(false);
    }
  }
}
