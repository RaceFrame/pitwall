import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
/* Pull in the PITWALL theme (tokens + shared classes) first, then the
   landing-specific layer that unlocks page scrolling on top of it. */
import '@pitwall/ui';
import './styles.css';
import { App } from './app/App';

const rootEl = document.getElementById('root') as HTMLElement;
const app = (
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);

if (rootEl.hasChildNodes()) {
  ReactDOM.hydrateRoot(rootEl, app);
} else {
  ReactDOM.createRoot(rootEl).render(app);
}
