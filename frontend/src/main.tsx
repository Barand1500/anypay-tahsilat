import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './auth/AuthContext';
import { LicenseGate } from './license/LicenseGate';
import { BrandProvider } from './brand/BrandContext';
import { PermissionProvider } from './permissions/PermissionContext';
import { ThemeProvider } from './theme/ThemeProvider';
import { hydratePersonalPrefs } from './pages/settings/personalPrefs';
import './index.css';

hydratePersonalPrefs();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <LicenseGate>
          <BrandProvider>
            <AuthProvider>
              <PermissionProvider>
                <App />
              </PermissionProvider>
            </AuthProvider>
          </BrandProvider>
        </LicenseGate>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
