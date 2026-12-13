import type { CheckoutMethod } from '../api/types';

/** What the simulated checkout offers (bookings and monthly passes). */
export const METHODS: { value: CheckoutMethod; label: string }[] = [
  { value: 'UPI', label: 'UPI' },
  { value: 'CARD', label: 'Card' },
  { value: 'WALLET', label: 'Wallet' },
];
