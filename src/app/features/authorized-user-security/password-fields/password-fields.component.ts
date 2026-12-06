import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { PASSWORD_PATTERN, PasswordCheck, PasswordStrength, passwordChecks, passwordStrength } from '../authorized-user-security.model';

export type NewPasswordForm = FormGroup<{ password: FormControl<string>; confirmPassword: FormControl<string> }>;

const matchValidator: ValidatorFn = (g: AbstractControl): ValidationErrors | null => {
  const pw = g.get('password')?.value ?? '';
  const confirm = g.get('confirmPassword')?.value ?? '';
  return confirm && pw !== confirm ? { mismatch: true } : null;
};

/** A new password and its confirmation, with complexity validation matching the API. */
export function newPasswordForm(): NewPasswordForm {
  return new FormGroup({
    password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(128), Validators.pattern(PASSWORD_PATTERN)] }),
    confirmPassword: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  }, { validators: matchValidator });
}

/** New password + confirmation fields with show/hide, a strength meter and the rule checklist. */
@Component({
  selector: 'app-password-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatIconModule, MatButtonModule],
  template: `
    <div [formGroup]="form()" class="pf">
      <mat-form-field appearance="outline" class="pf-field">
        <mat-label>{{ label() }}</mat-label>
        <input matInput [type]="show() ? 'text' : 'password'" formControlName="password" autocomplete="new-password" maxlength="128" />
        <button mat-icon-button matSuffix type="button" (click)="show.set(!show())" [attr.aria-label]="show() ? 'Hide password' : 'Show password'">
          <mat-icon>{{ show() ? 'visibility_off' : 'visibility' }}</mat-icon>
        </button>
        @if (form().controls.password.hasError('pattern') && form().controls.password.touched) {
          <mat-error>The password does not meet the rules below</mat-error>
        } @else if (form().controls.password.hasError('required') && form().controls.password.touched) {
          <mat-error>Enter a password</mat-error>
        }
      </mat-form-field>

      <div class="pf-meter" [attr.data-score]="strength().score" aria-live="polite">
        <div class="pf-bars">@for (i of [1, 2, 3, 4]; track i) { <span [class.on]="strength().score >= i"></span> }</div>
        <span class="pf-meter-label">{{ strength().label }}</span>
      </div>
      <ul class="pf-rules" aria-label="Password rules">
        @for (c of checks(); track c.label) {
          <li [class.ok]="c.ok"><mat-icon>{{ c.ok ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon>{{ c.label }}</li>
        }
      </ul>

      <mat-form-field appearance="outline" class="pf-field">
        <mat-label>Confirm {{ label().toLowerCase() }}</mat-label>
        <input matInput [type]="showConfirm() ? 'text' : 'password'" formControlName="confirmPassword" autocomplete="new-password" maxlength="128" />
        <button mat-icon-button matSuffix type="button" (click)="showConfirm.set(!showConfirm())" [attr.aria-label]="showConfirm() ? 'Hide password' : 'Show password'">
          <mat-icon>{{ showConfirm() ? 'visibility_off' : 'visibility' }}</mat-icon>
        </button>
        @if (form().controls.confirmPassword.value && !form().hasError('mismatch')) {
          <mat-hint class="pf-match"><mat-icon>check</mat-icon> Passwords match</mat-hint>
        }
      </mat-form-field>
      @if (form().hasError('mismatch') && form().controls.confirmPassword.touched) {
        <p class="pf-error" role="alert">The passwords do not match.</p>
      }
    </div>
  `,
  styles: `
    .pf { display: flex; flex-direction: column; }
    .pf-field { width: 100%; }
    .pf-meter { display: flex; align-items: center; gap: 10px; margin: -8px 0 6px; }
    .pf-bars { display: flex; gap: 4px; flex: 1; }
    .pf-bars span { flex: 1; height: 5px; border-radius: 3px; background: var(--border, #dfe5ee); }
    .pf-meter[data-score='1'] .on { background: #d32f2f; }
    .pf-meter[data-score='2'] .on { background: #f9a825; }
    .pf-meter[data-score='3'] .on { background: #43a047; }
    .pf-meter[data-score='4'] .on { background: #1b5e20; }
    .pf-meter-label { min-width: 48px; font-size: 0.78rem; color: #6b7c93; text-align: right; }
    .pf-rules { list-style: none; margin: 0 0 14px; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 2px 12px; }
    .pf-rules li { display: flex; align-items: center; gap: 4px; font-size: 0.8rem; color: #6b7c93; }
    .pf-rules li mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .pf-rules li.ok { color: #2e7d32; }
    .pf-match { display: inline-flex; align-items: center; gap: 2px; color: #2e7d32; }
    .pf-match mat-icon { font-size: 14px; width: 14px; height: 14px; }
    .pf-error { margin: -14px 0 10px; color: var(--error, #d32f2f); font-size: 0.8rem; }
    @media (prefers-reduced-motion: no-preference) { .pf-bars span { transition: background 0.2s; } }
  `,
})
export class PasswordFieldsComponent implements OnInit {
  readonly form = input.required<NewPasswordForm>();
  readonly label = input('New password');
  private readonly destroyRef = inject(DestroyRef);

  protected readonly show = signal(false);
  protected readonly showConfirm = signal(false);
  protected readonly checks = signal<PasswordCheck[]>(passwordChecks(''));
  protected readonly strength = signal<PasswordStrength>(passwordStrength(''));

  ngOnInit(): void {
    const update = (pw: string) => { this.checks.set(passwordChecks(pw)); this.strength.set(passwordStrength(pw)); };
    update(this.form().controls.password.value);
    this.form().controls.password.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update);
  }
}
