import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@xterm/xterm/css/xterm.css';
import './styles.css';
import { App } from './App';
import { ConnectDialog } from './components/ConnectDialog';
import { store } from './lib/store';
import { loadTerminalFont } from './lib/terminalFont';

void Promise.all([store.init(), loadTerminalFont()]).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
      <ConnectDialog />
    </StrictMode>,
  );
});
