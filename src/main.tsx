import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Register iOS/PWA Service Worker only in production; in dev actively unregister stale SW/caches
// so Vite always serves fresh shader/physics/UI changes immediately.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    try {
      if (import.meta.env.PROD) {
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
      } else {
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => {
            regs.forEach((reg) => {
              void reg.unregister();
            });
          })
          .catch(() => {});
        if ('caches' in window) {
          caches
            .keys()
            .then((keys) => {
              keys.forEach((k) => {
                void caches.delete(k);
              });
            })
            .catch(() => {});
        }
      }
    } catch {
      // ignore on restricted browsers
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
