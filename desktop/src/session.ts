import { invoke } from '@tauri-apps/api/core';

export type Currency = 'USDT' | 'USDC' | 'MEC';
export type Budget = { budget: number; currency: Currency; saved: boolean };

export function enableProtection() {
  return invoke<Budget>('enable_protection');
}

export function saveBudget(amount: number, currency: Currency) {
  return invoke<Budget>('save_budget', { amount, currency });
}
