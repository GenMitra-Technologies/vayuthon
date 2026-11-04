import type { APIRoute } from 'astro';
import { hasTracks } from '../data/event.ts';

export const GET: APIRoute = async () => {
  const pages = [
    { loc: 'https://vayuthon.genmitra.com/', priority: '1.0', changefreq: 'daily' },
    { loc: 'https://vayuthon.genmitra.com/about/', priority: '0.9', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/about-the-event/', priority: '0.9', changefreq: 'weekly' },
    ...(hasTracks ? [{ loc: 'https://vayuthon.genmitra.com/tracks/', priority: '0.9', changefreq: 'weekly' }] : []),
    { loc: 'https://vayuthon.genmitra.com/prizes/', priority: '0.9', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/awards/', priority: '0.9', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/schedule/', priority: '0.9', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/venue/', priority: '0.9', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/faq/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/coordinators/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/partner-colleges/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/sponsors/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/showcase/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/leaderboard/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/live/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/contact/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/verify/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/event-feedback/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/guidelines/', priority: '0.7', changefreq: 'monthly' },
    { loc: 'https://vayuthon.genmitra.com/hackathon-in-guntur/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/hardware-hackathon-india/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/how-to-register/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/what-to-bring/', priority: '0.8', changefreq: 'weekly' },
    { loc: 'https://vayuthon.genmitra.com/terms/', priority: '0.5', changefreq: 'monthly' },
    { loc: 'https://vayuthon.genmitra.com/privacy/', priority: '0.5', changefreq: 'monthly' },
    { loc: 'https://vayuthon.genmitra.com/refunds/', priority: '0.5', changefreq: 'monthly' },
    { loc: 'https://vayuthon.genmitra.com/shipping/', priority: '0.5', changefreq: 'monthly' },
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
