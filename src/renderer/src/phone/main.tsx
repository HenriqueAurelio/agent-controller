import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './phone.css';
import { PhoneApp } from './PhoneApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PhoneApp />
  </StrictMode>,
);
