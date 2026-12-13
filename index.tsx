import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './src/App';
import { ThemeProvider } from './src/contexts/ThemeContext';
import { AuthProvider } from './src/contexts/AuthContext';
import { SecurityPasswordProvider } from './src/contexts/SecurityPasswordContext';
import { CloudSyncProvider } from './src/contexts/CloudSyncContext';

// Unregister any stale PWA service workers during local development so external
// browsers (e.g. desktop Chrome) always render live Vite modules instead of old caches.
if (import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const registration of registrations) {
            registration.unregister();
        }
    }).catch(() => {});
}

const container = document.getElementById('root');
if (container) {
    const root = createRoot(container);
    root.render(
        <React.StrictMode>
            <BrowserRouter>
                <ThemeProvider>
                    <AuthProvider>
                        <SecurityPasswordProvider>
                            <CloudSyncProvider>
                                <App />
                            </CloudSyncProvider>
                        </SecurityPasswordProvider>
                    </AuthProvider>
                </ThemeProvider>
            </BrowserRouter>
        </React.StrictMode>
    );
}
