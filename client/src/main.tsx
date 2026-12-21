import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './styles.css';
import { AuthProvider, LocationProvider, ThemeProvider, ToastProvider } from './ctx';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider><ToastProvider><AuthProvider><LocationProvider><BrowserRouter><App /></BrowserRouter></LocationProvider></AuthProvider></ToastProvider></ThemeProvider>
  </StrictMode>,
);
