import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { App } from './app/App';
import { getRouteSeo, PRERENDER_ROUTES, renderHeadTags } from './app/seo';

export { PRERENDER_ROUTES };

export function render(url: string): { html: string; head: string } {
  const seo = getRouteSeo(url);
  const html = renderToString(
    <StrictMode>
      <StaticRouter location={url}>
        <App />
      </StaticRouter>
    </StrictMode>,
  );
  return {
    html,
    head: renderHeadTags(seo),
  };
}
