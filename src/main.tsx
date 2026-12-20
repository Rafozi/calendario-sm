import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import './app/estilo.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
// O service worker é registrado pelo AvisoNovaVersao, que avisa quando há versão nova.
