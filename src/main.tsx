import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './app/App';
import './app/estilo.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

// Versão nova publicada: o service worker assume e a página recarrega sozinha,
// ao abrir o app, para ninguém ficar preso na versão antiga guardada no aparelho.
registerSW({ immediate: true });
