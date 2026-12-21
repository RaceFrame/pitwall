import { Link } from 'react-router-dom';
import { LIcon } from './shared';

export function NotFoundPage() {
  return (
    <section className="lp-section lp-subhero" style={{ textAlign: 'center', paddingBottom: 80 }}>
      <span className="lp-eyebrow">404 · OFF TRACK</span>
      <h1 className="lp-title">
        Page Not
        <span className="stroke">Found.</span>
      </h1>
      <p className="lp-sub" style={{ marginLeft: 'auto', marginRight: 'auto' }}>
        That URL doesn&apos;t exist on PITWALL. Head back to the pit lane or jump straight to
        one of our sim overlays.
      </p>
      <div className="lp-hero-cta" style={{ justifyContent: 'center' }}>
        <Link className="btn primary lg" to="/">
          Back to Home
          <LIcon name="arrowRight" size={15} />
        </Link>
        <Link className="btn lg" to="/lmu-overlay">
          LMU Overlay
        </Link>
        <Link className="btn ghost lg" to="/lap-analysis">
          Lap Analysis
        </Link>
      </div>
    </section>
  );
}
