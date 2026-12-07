import { type ReactNode, useEffect, useMemo, useState } from 'react';
import ModalPortal from '../ModalPortal';

interface Sponsor { id: string; name: string; tier: string; category?: string; subtitle?: string; logo_url?: string | null; website_url?: string | null; display_order?: number; is_featured?: boolean; featured_message?: string; banner_url?: string | null; offer_url?: string | null; offer_label?: string | null; offer_description?: string | null; offer_instructions?: string | null; benefit_claim_url?: string | null; }
const safeUrl = (value?: string | null) => { if (!value || typeof window === 'undefined') return null; try { const url = new URL(value, window.location.origin); return url.protocol === 'https:' || (url.origin === window.location.origin && value.startsWith('/')) ? url.href : null; } catch { return null; } };

function partnerLabel(sponsor: Sponsor) {
  if (sponsor.is_featured) return 'Featured partner';
  const tier = sponsor.tier?.trim();
  if (!tier) return 'Partner';
  const label = tier[0].toUpperCase() + tier.slice(1);
  return /\bpartner$/i.test(tier) ? label : `${label} partner`;
}

export default function SponsorZone({ apiBase, confirmed = false, children }: { apiBase: string; confirmed?: boolean; children?: ReactNode }) {
  const [sponsors, setSponsors] = useState<Sponsor[] | null>(null);
  const [detailsSponsor, setDetailsSponsor] = useState<Sponsor | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoadError(false);
    setSponsors(null);
    setDetailsSponsor(null);
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    const load = async () => {
      try {
        const response = await fetch(`${apiBase}/api/content/sponsors`, { cache: 'no-cache', signal: controller.signal });
        const data = await response.json();
        if (!response.ok || data?.success !== true || !Array.isArray(data.sponsors) ||
          !data.sponsors.every((sponsor: any) => typeof sponsor?.id === 'string' && typeof sponsor.name === 'string'
            && (sponsor.tier == null || typeof sponsor.tier === 'string'))) throw new Error();
        if (active) setSponsors(data.sponsors);
      } catch {
        if (active) setLoadError(true);
      } finally {
        window.clearTimeout(timeout);
      }
    };
    void load();
    return () => { active = false; controller.abort(); };
  }, [apiBase, attempt]);
  const partnerList = sponsors ?? [];
  const featured = useMemo(() => (sponsors || []).filter((sponsor) => sponsor.is_featured), [sponsors]);
  const hasSponsors = partnerList.length > 0;
  const activeFeature = featured[0];
  const railSponsors = [...partnerList].sort((a, b) => (a.display_order || 0) - (b.display_order || 0)).slice(0, 3);
  const logo = (sponsor: Sponsor, className = 'sponsor-zone-logo') => { const logoUrl = safeUrl(sponsor.logo_url); return logoUrl ? <img className={className} src={logoUrl} alt={`${sponsor.name} logo`} loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : null; };
  const bannerUrl = safeUrl(activeFeature?.banner_url);
  return <div className={hasSponsors ? "sponsor-zone" : undefined} role={hasSponsors ? "region" : undefined} aria-labelledby={hasSponsors ? "sponsor-zone-title" : undefined}>
    {activeFeature && <article className="sponsor-featured" style={bannerUrl ? { backgroundImage: `linear-gradient(90deg, rgba(11,15,25,.96), rgba(15,23,42,.76)), url(${bannerUrl})` } : undefined} aria-label={`Featured sponsor: ${activeFeature.name}`}><div className="sponsor-featured-copy"><span className="sponsor-zone-kicker">// FEATURED {activeFeature.tier}</span><div className="sponsor-featured-brand">{logo(activeFeature, 'sponsor-featured-logo')}<strong>{activeFeature.name}</strong></div><p>{activeFeature.featured_message || activeFeature.subtitle || 'Supporting VAYUTHON participants.'}</p>{safeUrl(activeFeature.offer_url || activeFeature.website_url) && <a className="sponsor-featured-link" href={safeUrl(activeFeature.offer_url || activeFeature.website_url)!} target="_blank" rel="noopener noreferrer">{activeFeature.offer_label || 'Learn more'} ↗</a>}{safeUrl(activeFeature.benefit_claim_url) && (confirmed ? <a className="sponsor-featured-link" href={safeUrl(activeFeature.benefit_claim_url)!} target="_blank" rel="noopener noreferrer">Claim benefit ↗</a> : <span className="sponsor-featured-link" aria-disabled="true" title="Confirm your squad registration to claim this benefit">Claim benefit · Confirm registration</span>)}</div></article>}
    <div className={hasSponsors ? "sponsor-dashboard-layout" : undefined}>
      <div className={hasSponsors ? "sponsor-dashboard-primary" : undefined}>
        {children}
        {loadError && <section className="dash-card">
          <p role="alert">Partner resources couldn’t be loaded.</p>
          <button type="button" className="btn-builder-white" onClick={() => setAttempt(value => value + 1)}>Retry partner resources</button>
        </section>}
        {hasSponsors && <section className="sponsor-resource-section" aria-labelledby="sponsor-zone-title">
          <div className="sponsor-zone-heading"><div><span className="sponsor-zone-kicker">// SPONSORED RESOURCES</span><h2 id="sponsor-zone-title">Innovation partner resources</h2><p>Approved tools, offers, and information from VAYUTHON partners.</p></div><a href="/sponsors">Explore all partners →</a></div>
          <div className="sponsor-resource-grid">{partnerList.map((sponsor) => { const hasDetails = Boolean(sponsor.subtitle || sponsor.offer_description || sponsor.offer_instructions); const primaryUrl = safeUrl(sponsor.offer_url || sponsor.website_url); const claimUrl = safeUrl(sponsor.benefit_claim_url); return <article className="sponsor-resource-card" key={sponsor.id}><div className="sponsor-resource-top"><span>{sponsor.category || sponsor.tier}</span>{logo(sponsor)}</div><h3>{sponsor.name}</h3>{hasDetails ? <button type="button" className="sponsor-resource-details-button" onClick={() => setDetailsSponsor(sponsor)}>View details</button> : primaryUrl ? <a href={primaryUrl} target="_blank" rel="noopener noreferrer">{sponsor.offer_label || 'Visit partner'} ↗</a> : claimUrl ? <a href={claimUrl} target="_blank" rel="noopener noreferrer">Claim benefit ↗</a> : null}</article>; })}</div>
          <ModalPortal isOpen={Boolean(detailsSponsor)} onClose={() => setDetailsSponsor(null)} labelledBy="sponsor-details-title" maxWidth="620px">
            {detailsSponsor && <div className="sponsor-details-content"><div className="sponsor-resource-top"><span>{detailsSponsor.category || detailsSponsor.tier}</span>{logo(detailsSponsor)}</div><h2 id="sponsor-details-title">{detailsSponsor.name}</h2>{detailsSponsor.subtitle && <p>{detailsSponsor.subtitle}</p>}{detailsSponsor.offer_description && <p className="sponsor-offer">{detailsSponsor.offer_description}</p>}{detailsSponsor.offer_instructions && <p className="sponsor-instructions">{detailsSponsor.offer_instructions}</p>}<div className="sponsor-details-actions">{safeUrl(detailsSponsor.offer_url || detailsSponsor.website_url) && <a href={safeUrl(detailsSponsor.offer_url || detailsSponsor.website_url)!} target="_blank" rel="noopener noreferrer">{detailsSponsor.offer_label || 'Visit partner'} ↗</a>}{safeUrl(detailsSponsor.benefit_claim_url) && (confirmed ? <a href={safeUrl(detailsSponsor.benefit_claim_url)!} target="_blank" rel="noopener noreferrer">Claim benefit ↗</a> : <span aria-disabled="true" title="Confirm your squad registration to claim this benefit">Claim benefit · Confirm registration</span>)}</div></div>}
          </ModalPortal>
        </section>}
      </div>
      {hasSponsors && <aside className="sponsor-partner-rail" aria-label="Sponsor highlights">
        {railSponsors.map((sponsor) => <article className="sponsor-rail-card" key={sponsor.id}><div className="sponsor-rail-heading"><span>{partnerLabel(sponsor)}</span><em>SPONSORED</em></div>{logo(sponsor, 'sponsor-rail-logo')}<h2>{sponsor.name}</h2><p>{sponsor.featured_message || sponsor.offer_description || sponsor.subtitle || 'Supporting VAYUTHON participants.'}</p>{(sponsor.subtitle || sponsor.offer_description || sponsor.offer_instructions) && <button type="button" className="sponsor-resource-details-button" onClick={() => setDetailsSponsor(sponsor)}>View details</button>}{safeUrl(sponsor.offer_url || sponsor.website_url) && <a href={safeUrl(sponsor.offer_url || sponsor.website_url)!} target="_blank" rel="noopener noreferrer">{sponsor.offer_label || 'Explore benefits'} ↗</a>}{safeUrl(sponsor.benefit_claim_url) && (confirmed ? <a href={safeUrl(sponsor.benefit_claim_url)!} target="_blank" rel="noopener noreferrer">Claim benefit ↗</a> : <span aria-disabled="true" title="Confirm your squad registration to claim this benefit">Claim benefit · Confirm registration</span>)}</article>)}
      </aside>}
    </div>
  </div>;
}
