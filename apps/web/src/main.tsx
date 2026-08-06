import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { AuthProvider } from './hooks/useAuth';
import { BootstrapProvider } from './hooks/useBootstrap';
import { LocaleProvider } from './hooks/useLocale';
import { ShowcaseToastProvider } from './components/showcase/ShowcaseToast';
import { ThemeProvider } from './hooks/useTheme';
import './styles/globals.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <ShowcaseToastProvider>
          <AuthProvider>
            <BootstrapProvider>
              <LocaleProvider>
                <App />
              </LocaleProvider>
            </BootstrapProvider>
          </AuthProvider>
        </ShowcaseToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
