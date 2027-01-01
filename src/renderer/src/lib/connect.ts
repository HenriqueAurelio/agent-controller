// The connection of an account in course, shown by ConnectDialog over whatever is open.
import { useSyncExternalStore } from 'react';
import type { ConnectState } from '@shared/accounts';
import type { AgentProfileId } from '@shared/session';

interface Connect {
  /** Null: nothing open. Without a provider, the dialog asks which one. */
  open: { profile?: AgentProfileId; accountId?: string } | null;
  state: ConnectState | null;
}

let current: Connect = { open: null, state: null };
const listeners = new Set<() => void>();

function set(patch: Partial<Connect>): void {
  current = { ...current, ...patch };
  listeners.forEach((listener) => listener());
}

let listening = false;
export function openConnect(open: NonNullable<Connect['open']> = {}): void {
  if (!listening) window.api.on('accounts:connecting', (state) => set({ state }));
  listening = true;
  set({ open, state: null });
}

export function closeConnect(): void {
  set({ open: null, state: null });
  void window.api.invoke('accounts:connectCancel');
}

export function useConnect(): Connect {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
