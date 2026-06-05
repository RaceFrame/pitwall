import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';
/* Pull in the PITWALL theme (tokens + shared classes) first, then the
   landing-specific layer that unlocks page scrolling on top of it. */
import '@simracing/ui';
import './styles.css';
import { Landing } from './app/landing';

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);
root.render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
