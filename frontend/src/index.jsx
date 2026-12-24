import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { checkForAppUpdate } from './appUpdate';
import '@fontsource-variable/urbanist/wght.css';
import './styles.css';
import './utils/install';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Android app only: announce a new APK when native code changed.
checkForAppUpdate();

// Works without internet: the page and the last games, news and covers are kept on the phone.
// The Android app has its own offline page and always opens the published site.
if (import.meta.env.PROD && 'serviceWorker' in navigator && !window.Capacitor?.isNativePlatform?.()) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
