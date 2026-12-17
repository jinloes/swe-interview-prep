import '@mantine/core/styles.css';
import './page.css';
import './practice.css';
import './bridge';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { monitorDisplay } from './displayRecovery';

monitorDisplay(() => !Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
  'textarea, input[type="text"]:not([readonly]), input:not([type]):not([readonly])',
)).some((field) => field.value !== ''));
createRoot(document.getElementById('root')!).render(<App />);

if (import.meta.env.DEV) {
  void import('./sample').then((sample) => sample.renderSample());
}