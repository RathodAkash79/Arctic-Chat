'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { E2EEStatus } from '@/hooks/useE2EE';
import type { StoredIdentity } from '@/lib/e2eeStorage';

export interface E2EEContextValue {
  status: E2EEStatus;
  identity: StoredIdentity | null;
  fingerprint: string | null;
  error: string;
  setupPin: (pin: string) => Promise<void>;
  unlockWithPin: (pin: string) => Promise<void>;
  changePin: (currentPin: string, newPin: string) => Promise<void>;
  resetKeysWithNewPin: (newPin: string) => Promise<void>;
  lockDevice: () => Promise<void>;
}

const E2EEContext = createContext<E2EEContextValue | null>(null);

export function E2EEProvider({
  value,
  children,
}: {
  value: E2EEContextValue;
  children: ReactNode;
}) {
  return <E2EEContext.Provider value={value}>{children}</E2EEContext.Provider>;
}

export function useE2EEContext(): E2EEContextValue {
  const ctx = useContext(E2EEContext);
  if (!ctx) {
    throw new Error('useE2EEContext must be used inside E2EEProvider');
  }
  return ctx;
}
