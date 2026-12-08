import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import '@fontsource/anton';
import '@fontsource/caveat-brush';
import 'party-kit/client/styles.css';
import './styles/app.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
