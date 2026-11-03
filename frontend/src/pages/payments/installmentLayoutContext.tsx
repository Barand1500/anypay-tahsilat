import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { getAppDefaults } from '../settings/defaultsStore';
import { normalizeInstallmentLayout, type InstallmentLayout } from '../settings/installmentLayoutTypes';

/** Sağlayıcı verilmezse (panel) kayıtlı varsayılanlardan okunur; /pay ve önizleme sağlayıcı ile verir */
export const InstallmentLayoutContext = createContext<InstallmentLayout | null>(null);

export function useInstallmentLayout(): InstallmentLayout {
  const provided = useContext(InstallmentLayoutContext);
  const [stored, setStored] = useState(() => getAppDefaults().installmentLayout);
  useEffect(() => {
    const onChange = () => setStored(getAppDefaults().installmentLayout);
    window.addEventListener('anypay:defaults', onChange);
    return () => window.removeEventListener('anypay:defaults', onChange);
  }, []);
  return provided ?? stored;
}

export function InstallmentLayoutProvider({
  value,
  children,
}: {
  value: unknown;
  children: ReactNode;
}) {
  return (
    <InstallmentLayoutContext.Provider value={value ? normalizeInstallmentLayout(value) : null}>
      {children}
    </InstallmentLayoutContext.Provider>
  );
}
