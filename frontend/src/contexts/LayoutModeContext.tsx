import React, { createContext, useContext, useEffect, useState } from 'react';

export type LayoutMode = 'simple' | 'complex';

const STORAGE_KEY = 'aces-layout-mode';

/** Paths that are part of the simple-mode shell. Any other path renders in the
 *  complex shell (the existing Layout) even when the user's preferred mode is
 *  'simple' — that's the "auto-switch on legacy routes" behavior. */
export const SIMPLE_PATHS = ['/today', '/your-ads', '/make-more', '/creatives'] as const;

interface LayoutModeContextValue {
  /** User's persisted preference. */
  mode: LayoutMode;
  /** Persist a new preference. Caller decides whether to also navigate. */
  setMode: (mode: LayoutMode) => void;
}

const LayoutModeContext = createContext<LayoutModeContextValue>({
  mode: 'simple',
  setMode: () => {},
});

export const useLayoutMode = () => useContext(LayoutModeContext);

function loadSaved(): LayoutMode {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'simple' || v === 'complex') return v;
  } catch {}
  return 'simple';
}

export const LayoutModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<LayoutMode>(loadSaved);

  const setMode = (next: LayoutMode) => {
    setModeState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch {}
  };

  // Keep multiple tabs in sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && (e.newValue === 'simple' || e.newValue === 'complex')) {
        setModeState(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return (
    <LayoutModeContext.Provider value={{ mode, setMode }}>
      {children}
    </LayoutModeContext.Provider>
  );
};

/** True when the given path belongs to the simple-mode router. */
export function isSimplePath(pathname: string): boolean {
  return (SIMPLE_PATHS as readonly string[]).includes(pathname);
}
