import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { Landing } from './landing';
import { LapAnalysisPage } from './LapAnalysisPage';
import { LmuSetupGuidePage } from './LmuSetupGuidePage';
import { NotFoundPage } from './NotFoundPage';
import { SimOverlayPage } from './SimOverlayPage';
import { canonicalUrl, getRouteSeo } from './seo';
import { SiteLayout } from './shared';

function upsertMeta(selector: string, attrName: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/** Keep document head tags & scroll position synced during client-side route transitions. */
function RouteEffects() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    const seo = getRouteSeo(pathname);
    document.title = seo.title;
    upsertMeta('meta[name="description"]', 'name', 'description', seo.description);
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', seo.ogTitle ?? seo.title);
    upsertMeta('meta[property="og:description"]', 'property', 'og:description', seo.ogDescription ?? seo.description);
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl(seo.path));

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (seo.noindex) {
      canonical?.remove();
    } else {
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = canonicalUrl(seo.path);
    }

    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView();
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  return null;
}

export function App() {
  return (
    <SiteLayout>
      <RouteEffects />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/lmu-overlay" element={<SimOverlayPage sim="lmu" />} />
        <Route path="/iracing-overlay" element={<SimOverlayPage sim="iracing" />} />
        <Route path="/acc-overlay" element={<SimOverlayPage sim="acc" />} />
        <Route path="/lap-analysis" element={<LapAnalysisPage />} />
        <Route path="/guides/lmu-overlay-setup" element={<LmuSetupGuidePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </SiteLayout>
  );
}
