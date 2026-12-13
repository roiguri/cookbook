import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

interface BootSplashContextValue {
  homeReady: boolean;
  markHomeReady: () => void;
}

const BootSplashContext = createContext<BootSplashContextValue>({
  homeReady: false,
  markHomeReady: () => {},
});

export function BootSplashProvider({ children }: { children: React.ReactNode }) {
  const [homeReady, setHomeReady] = useState(false);

  const markHomeReady = useCallback(() => {
    setHomeReady((prev) => (prev ? prev : true));
  }, []);

  const value = useMemo<BootSplashContextValue>(
    () => ({ homeReady, markHomeReady }),
    [homeReady, markHomeReady],
  );

  return <BootSplashContext.Provider value={value}>{children}</BootSplashContext.Provider>;
}

export function useBootSplash(): BootSplashContextValue {
  return useContext(BootSplashContext);
}
