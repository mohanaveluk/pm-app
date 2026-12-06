import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService } from '../../../services/auth.service';
import { AuthorizedUserSecurityService } from '../authorized-user-security.service';
import { apiMessage } from '../authorized-user-security.model';
import { PasswordFieldsComponent, newPasswordForm } from '../password-fields/password-fields.component';

type Mode = 'activate' | 'reset';
/** Whose link it is: staff / external user accounts, or external authorized bid openers. */
export type ResetAudience = 'staff' | 'authorized';
type View = 'checking' | 'form' | 'invalid' | 'done';

/**
 * Public page reached from an emailed, single-use link:
 *   /authorized-user/activate?token=…        — first-time activation of an external bid opener (sets the password, verifies the email)
 *   /authorized-user/reset-password?token=…  — bid opener password reset
 *   /auth/reset-password?token=…             — staff / external user reset, or the set-password link an administrator sent
 * The token is removed from the address bar as soon as it is read, so it is not kept in history or sent as a referrer.
 */
@Component({
  selector: 'app-authorized-user-token',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ReactiveFormsModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule, PasswordFieldsComponent],
  templateUrl: './authorized-user-token.component.html',
  styleUrl: './public-card.scss',
})
export class AuthorizedUserTokenComponent implements OnInit {
  private readonly api = inject(AuthorizedUserSecurityService);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly auth = inject(AuthService);

  protected readonly mode: Mode = this.route.snapshot.data['mode'] === 'reset' ? 'reset' : 'activate';
  protected readonly audience: ResetAudience = this.route.snapshot.data['audience'] === 'staff' ? 'staff' : 'authorized';
  protected readonly forgotLink = this.audience === 'staff' ? '/auth/forgot-password' : '/authorized-user/forgot-password';
  protected readonly form = newPasswordForm();
  protected readonly view = signal<View>('checking');
  protected readonly firstName = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly submitting = signal(false);
  private token = '';

  async ngOnInit(): Promise<void> {
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
    this.location.replaceState(this.location.path().split('?')[0]);
    if (!this.token) { this.view.set('invalid'); return; }
    if (this.mode === 'reset') { this.view.set('form'); return; }   // validated on submit (no token oracle for resets)
    try {
      const r = await this.api.checkActivation(this.token);
      this.firstName.set(r.firstName);
      this.view.set(r.valid ? 'form' : 'invalid');
    } catch {
      this.view.set('invalid');
    }
  }

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.submitting()) return;
    const { password, confirmPassword } = this.form.getRawValue();
    this.submitting.set(true);
    this.error.set(null);
    try {
      if (this.mode === 'activate') await this.api.activate(this.token, password, confirmPassword);
      else if (this.audience === 'staff') await this.auth.resetPasswordWithLink(this.token, password, confirmPassword);
      else await this.api.resetPassword(this.token, password, confirmPassword);
      this.form.reset();
      this.view.set('done');
    } catch (e) {
      this.error.set(apiMessage(e, 'Something went wrong. Please try again.'));
    } finally {
      this.submitting.set(false);
    }
  }
}
