import { create } from 'zustand';

export const AI_CONSENT_VERSION = 'teacher-ivan-ai-v2';

let resolveConsent: ((accepted: boolean) => void) | undefined;
let pending: Promise<boolean> | undefined;

export const useAiConsent = create<{
  accepted: boolean;
  open: boolean;
  request: () => Promise<boolean>;
  decide: (accepted: boolean) => void;
}>((set, get) => ({
  accepted: false,
  open: false,
  request() {
    if (get().accepted) return Promise.resolve(true);
    if (pending) return pending;
    pending = new Promise((resolve) => { resolveConsent = resolve; });
    set({ open: true });
    return pending;
  },
  decide(accepted) {
    const resolve = resolveConsent;
    resolveConsent = undefined;
    pending = undefined;
    set({ accepted, open: false });
    resolve?.(accepted);
  },
}));
