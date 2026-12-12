import type { LoginRequest, RegisterRequest } from '../api/types';

export type AuthErrors = Partial<Record<keyof RegisterRequest, string>>;

/** Deliberately loose (the server has the final say): something@something.something. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Same rules as the API's RegisterRequest: BCrypt reads at most 72 bytes of a password. */
export function validateRegistration(form: RegisterRequest): AuthErrors {
  const errors: AuthErrors = {};
  if (!EMAIL_PATTERN.test(form.email.trim()) || form.email.trim().length > 254) {
    errors.email = 'Enter a valid email address';
  }
  const bytes = new TextEncoder().encode(form.password).length;
  if (form.password.length < 8) errors.password = 'At least 8 characters';
  else if (bytes > 72) errors.password = 'At most 72 characters';
  if (!form.displayName.trim()) errors.displayName = 'Enter your name';
  else if (form.displayName.trim().length > 80) errors.displayName = 'At most 80 characters';
  return errors;
}

export function validateLogin(form: LoginRequest): AuthErrors {
  const errors: AuthErrors = {};
  if (!form.email.trim()) errors.email = 'Enter your email';
  if (!form.password) errors.password = 'Enter your password';
  return errors;
}
