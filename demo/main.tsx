import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createGuide, localStorageGuideStore } from '../src';
import '../src/styles.css';
import './demo.css';
import { App } from './App';
import { demoManifest } from './manifest';

const controller = createGuide(demoManifest, { store: localStorageGuideStore() });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App controller={controller} />
  </StrictMode>,
);
