import { siteUrl } from '../data/site.ts';
import type { APIRoute } from 'astro';
import { hasTracks } from '../data/event.ts';

export const GET: APIRoute = async () => {
  const pages = [
    { loc: `${siteUrl}/`, priority: '1.0', changefreq: 'daily' },
    { loc: `${siteUrl}/about/`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${siteUrl}/about-the-event/`, priority: '0.9', changefreq: 'weekly' },
    ...(hasTracks ? [{ loc: `${siteUrl}/tracks/`, priority: '0.9', changefreq: 'weekly' }] : []),
    { loc: `${siteUrl}/prizes/`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${siteUrl}/awards/`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${siteUrl}/schedule/`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${siteUrl}/venue/`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${siteUrl}/faq/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/coordinators/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/colleges/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/partner-colleges/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/sponsors/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/showcase/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/ambassadors/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/ambassadors/apply/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/leaderboard/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/live/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/contact/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/guidelines/`, priority: '0.7', changefreq: 'monthly' },
    { loc: `${siteUrl}/plans/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/hackathon-in-guntur/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/hardware-hackathon-india/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/how-to-register/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/what-to-bring/`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${siteUrl}/terms/`, priority: '0.5', changefreq: 'monthly' },
    { loc: `${siteUrl}/privacy/`, priority: '0.5', changefreq: 'monthly' },
    { loc: `${siteUrl}/refunds/`, priority: '0.5', changefreq: 'monthly' },
    { loc: `${siteUrl}/shipping/`, priority: '0.5', changefreq: 'monthly' },
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url>
    <loc>${p.loc}</loc>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`).join('\n')}
</urlset>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
