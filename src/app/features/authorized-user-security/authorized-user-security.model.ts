/** Account of an external authorized bid opener, as returned by GET /authorized-user-security/profile. */
export interface AuthorizedUserProfile {
  fullName: string;
  email: string;
  organization: string | null;
  designation: string | null;
  country: string | null;
  userType: 'EXTERNAL';
  accountStatus: 'ACTIVE' | 'INACTIVE' | 'PENDING_ACTIVATION' | 'LOCKED';
  activatedAt: string | null;
  passwordChangedAt: string | null;
}

export interface ActivationCheck {
  valid: boolean;
  firstName: string | null;
}

/** Mirrors the API rule (PASSWORD_PATTERN) — the server re-validates, this is only for feedback. */
export const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{10,128}$/;
export const PASSWORD_RULE_TEXT = 'At least 10 characters with an upper-case letter, a lower-case letter, a digit and a symbol.';

export interface PasswordCheck {
  label: string;
  ok: boolean;
}

export function passwordChecks(pw: string): PasswordCheck[] {
  return [
    { label: 'At least 10 characters', ok: pw.length >= 10 },
    { label: 'An upper-case letter', ok: /[A-Z]/.test(pw) },
    { label: 'A lower-case letter', ok: /[a-z]/.test(pw) },
    { label: 'A digit', ok: /\d/.test(pw) },
    { label: 'A symbol', ok: /[^A-Za-z0-9]/.test(pw) },
  ];
}

export type PasswordStrength = { score: 0 | 1 | 2 | 3 | 4; label: string };

/** 0 empty … 4 strong: the rule checks plus extra credit for length. */
export function passwordStrength(pw: string): PasswordStrength {
  if (!pw) return { score: 0, label: '' };
  const passed = passwordChecks(pw).filter((c) => c.ok).length;
  if (passed < 3) return { score: 1, label: 'Weak' };
  if (passed < 5) return { score: 2, label: 'Fair' };
  return pw.length >= 14 ? { score: 4, label: 'Strong' } : { score: 3, label: 'Good' };
}

/** The API error text, or a fallback. */
export function apiMessage(err: unknown, fallback: string): string {
  const e = err as { error?: { message?: string | string[] }; status?: number };
  if (e?.status === 429) return 'Too many attempts — please wait a few minutes and try again.';
  const m = e?.error?.message;
  return (Array.isArray(m) ? m[0] : m) || fallback;
}
