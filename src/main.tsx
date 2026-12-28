import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { DevCssEditor } from './components/DevCssEditor';
import './index.css';
import './styles.overrides.css';

const showDevCssEditor = import.meta.env.DEV && import.meta.env.VITE_APP_MODE !== 'player';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    {showDevCssEditor && <DevCssEditor />}
  </StrictMode>
);
