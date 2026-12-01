import React, { type ReactNode, useEffect, useMemo, useState } from 'react';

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
  useEffect(() => { let active = true; fetch(`${apiBase}/api/content/sponsors`, { cache: 'no-cache' }).then(async (response) => { if (!response.ok) throw new Error(); const data = await response.json(); if (active && data.success && Array.isArray(data.sponsors)) setSponsors(data.sponsors); }).catch(() => { if (active) setSponsors([]); }); return () => { active = false; }; }, [apiBase]);
  const featured = useMemo(() => (sponsors || []).filter((sponsor) => sponsor.is_featured), [sponsors]);
  if (!sponsors?.length) return <>{children}</>;
  const activeFeature = featured[0];
  const railSponsors = [...sponsors].sort((a, b) => (a.display_order || 0) - (b.display_order || 0)).slice(0, 3);
  const logo = (sponsor: Sponsor, className = 'sponsor-zone-logo') => { const logoUrl = safeUrl(sponsor.logo_url); return logoUrl ? <img className={className} src={logoUrl} alt={`${sponsor.name} logo`} loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : null; };
  const bannerUrl = safeUrl(activeFeature?.banner_url);
  return <section className="sponsor-zone" aria-labelledby="sponsor-zone-title">
    {activeFeature && <article className="sponsor-featured" style={bannerUrl ? { backgroundImage: `linear-gradient(90deg, rgba(11,15,25,.96), rgba(15,23,42,.76)), url(${bannerUrl})` } : undefined} aria-label={`Featured sponsor: ${activeFeature.name}`}><div className="sponsor-featured-copy"><span className="sponsor-zone-kicker">// FEATURED {activeFeature.tier}</span><div className="sponsor-featured-brand">{logo(activeFeature, 'sponsor-featured-logo')}<strong>{activeFeature.name}</strong></div><p>{activeFeature.featured_message || activeFeature.subtitle || 'Supporting VAYUTHON participants.'}</p>{safeUrl(activeFeature.offer_url || activeFeature.website_url) && <a className="sponsor-featured-link" href={safeUrl(activeFeature.offer_url || activeFeature.website_url)!} target="_blank" rel="noopener noreferrer">{activeFeature.offer_label || 'Learn more'} ↗</a>}{safeUrl(activeFeature.benefit_claim_url) && (confirmed ? <a className="sponsor-featured-link" href={safeUrl(activeFeature.benefit_claim_url)!} target="_blank" rel="noopener noreferrer">Claim benefit ↗</a> : <span className="sponsor-featured-link" aria-disabled="true" title="Confirm your squad registration to claim this benefit">Claim benefit · Confirm registration</span>)}</div></article>}
    <div className="sponsor-dashboard-layout">
      <div className="sponsor-dashboard-primary">
        {children}
        <section className="sponsor-resource-section" aria-labelledby="sponsor-zone-title">
          <div className="sponsor-zone-heading"><div><span className="sponsor-zone-kicker">// SPONSORED RESOURCES</span><h2 id="sponsor-zone-title">Innovation partner resources</h2><p>Approved tools, offers, and information from VAYUTHON partners.</p></div><a href="/sponsors">Explore all partners →</a></div>
          <div className="sponsor-resource-grid">{sponsors.map((sponsor) => <article className="sponsor-resource-card" key={sponsor.id}><div className="sponsor-resource-top"><span>{sponsor.category || sponsor.tier}</span>{logo(sponsor)}</div><h3>{sponsor.name}</h3>{sponsor.subtitle && <p>{sponsor.subtitle}</p>}{sponsor.offer_description && <p className="sponsor-offer">{sponsor.offer_description}</p>}{sponsor.offer_instructions && <p className="sponsor-instructions">{sponsor.offer_instructions}</p>}{safeUrl(sponsor.offer_url || sponsor.website_url) && <a href={safeUrl(sponsor.offer_url || sponsor.website_url)!} target="_blank" rel="noopener noreferrer">{sponsor.offer_label || 'Visit partner'} ↗</a>}{safeUrl(sponsor.benefit_claim_url) && (confirmed ? <a href={safeUrl(sponsor.benefit_claim_url)!} target="_blank" rel="noopener noreferrer">Claim benefit ↗</a> : <span aria-disabled="true" title="Confirm your squad registration to claim this benefit">Claim benefit · Confirm registration</span>)}</article>)}</div>
        </section>
      </div>
      <aside className="sponsor-partner-rail" aria-label="Sponsor highlights">
        {railSponsors.map((sponsor) => <article className="sponsor-rail-card" key={sponsor.id}><div className="sponsor-rail-heading"><span>{partnerLabel(sponsor)}</span><em>SPONSORED</em></div>{logo(sponsor, 'sponsor-rail-logo')}<h2>{sponsor.name}</h2><p>{sponsor.featured_message || sponsor.offer_description || sponsor.subtitle || 'Supporting VAYUTHON participants.'}</p>{safeUrl(sponsor.offer_url || sponsor.website_url) && <a href={safeUrl(sponsor.offer_url || sponsor.website_url)!} target="_blank" rel="noopener noreferrer">{sponsor.offer_label || 'Explore benefits'} ↗</a>}{safeUrl(sponsor.benefit_claim_url) && (confirmed ? <a href={safeUrl(sponsor.benefit_claim_url)!} target="_blank" rel="noopener noreferrer">Claim benefit ↗</a> : <span aria-disabled="true" title="Confirm your squad registration to claim this benefit">Claim benefit · Confirm registration</span>)}</article>)}
      </aside>
    </div>
  </section>;
}
