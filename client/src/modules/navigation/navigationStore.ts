import { create } from 'zustand';

export type AppView = 'map' | 'simulator' | 'schedule';

export function normalizeAppView(raw?: string | null): AppView {
  if (raw === 'simulator' || raw === 'schedule' || raw === 'map') {
    return raw;
  }
  // Route any historical/deep-linked legacy views ('path', 'lesson-generator', 'resources', 'games') to the Interactive Map
  return 'map';
}

interface NavigationState {
  activeView: AppView;
  setActiveView: (view: AppView | string) => void;
}

export const useNavigationStore = create<NavigationState>((set) => ({
  activeView: 'map',
  setActiveView: (view: AppView | string) => {
    const normalized = normalizeAppView(view);
    set({ activeView: normalized });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  },
}));
