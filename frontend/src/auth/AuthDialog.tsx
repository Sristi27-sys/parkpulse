import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { useState, type FormEvent } from 'react';
import { parkpulseApi, useLoginMutation, useRegisterMutation } from '../api/parkpulseApi';
import { problemOf } from '../api/problem';
import type { RegisterRequest } from '../api/types';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { signedIn } from './authSlice';
import { validateLogin, validateRegistration, type AuthErrors } from './validation';

type Tab = 'signIn' | 'register';

interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
  initialTab?: Tab;
}

export function AuthDialog({ open, onClose, initialTab = 'signIn' }: AuthDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      {/* Remounted on each opening, so the form starts empty. */}
      {open && <AuthForm initialTab={initialTab} onClose={onClose} />}
    </Dialog>
  );
}

function AuthForm({ initialTab, onClose }: { initialTab: Tab; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const mode = useAppSelector((s) => s.connection.mode);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [form, setForm] = useState<RegisterRequest>({ email: '', password: '', displayName: '' });
  const [errors, setErrors] = useState<AuthErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [login, loginState] = useLoginMutation();
  const [register, registerState] = useRegisterMutation();
  const busy = loginState.isLoading || registerState.isLoading;

  const set = (key: keyof RegisterRequest, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = tab === 'signIn' ? validateLogin(form) : validateRegistration(form);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;

    const result =
      tab === 'signIn'
        ? await login({ email: form.email.trim(), password: form.password })
        : await register({
            ...form,
            email: form.email.trim(),
            displayName: form.displayName.trim(),
          });
    if ('data' in result && result.data) {
      dispatch(signedIn({ response: result.data, origin: mode === 'demo' ? 'demo' : 'live' }));
      // Reservation lists depend on who is asking.
      dispatch(parkpulseApi.util.invalidateTags(['Reservations']));
      onClose();
      return;
    }
    const problem = problemOf(result.error);
    if (problem?.errors?.length) {
      setErrors(Object.fromEntries(problem.errors.map((e) => [e.field, e.message])) as AuthErrors);
    }
    setServerError(problem?.detail ?? 'Something went wrong. Please try again.');
  };

  return (
    <form onSubmit={submit} noValidate aria-label={tab === 'signIn' ? 'Sign in' : 'Create account'}>
      <DialogTitle sx={{ pb: 0 }}>
        <Tabs
          value={tab}
          onChange={(_, value: Tab) => {
            setTab(value);
            setErrors({});
            setServerError(null);
          }}
          variant="fullWidth"
        >
          <Tab value="signIn" label="Sign in" />
          <Tab value="register" label="Create account" />
        </Tabs>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 2 }}>
          <Typography variant="body2" color="text.secondary">
            {tab === 'signIn'
              ? 'See all your reservations in one place.'
              : 'Optional: you can always reserve as a guest with your number plate.'}
            {mode === 'demo' && ' Demo mode: accounts live in this browser tab only.'}
          </Typography>
          {serverError && <Alert severity="error">{serverError}</Alert>}
          {tab === 'register' && (
            <TextField
              label="Your name"
              value={form.displayName}
              onChange={(e) => set('displayName', e.target.value)}
              error={Boolean(errors.displayName)}
              helperText={errors.displayName}
              autoComplete="name"
              required
            />
          )}
          <TextField
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => set('email', e.target.value)}
            error={Boolean(errors.email)}
            helperText={errors.email}
            autoComplete="email"
            autoFocus
            required
          />
          <TextField
            label="Password"
            type="password"
            value={form.password}
            onChange={(e) => set('password', e.target.value)}
            error={Boolean(errors.password)}
            helperText={
              errors.password ?? (tab === 'register' ? 'At least 8 characters' : undefined)
            }
            autoComplete={tab === 'signIn' ? 'current-password' : 'new-password'}
            required
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" loading={busy}>
          {tab === 'signIn' ? 'Sign in' : 'Create account'}
        </Button>
      </DialogActions>
    </form>
  );
}
