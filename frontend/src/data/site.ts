// Public metadata and sitemap must use the same origin.
export const siteUrl = (import.meta.env?.PUBLIC_SITE_URL || 'https://vayuthon.genmitra.com').replace(/\/+$/, '');
