import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { checkForAppUpdate } from './appUpdate';
import './styles.css';
import './redesign.css';
import './mobile.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Android app only: announce a new APK when native code changed.
checkForAppUpdate();
