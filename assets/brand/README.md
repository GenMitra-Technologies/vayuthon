# VAYUTHON brand assets

`source/` preserves the four supplied Logo v2 exports unchanged. The PNG includes a tagline; the SVG, WebP, and JPEG are wordmark variants.

Website assets live in `frontend/public/brand/`:

- `vayuthon-logo.svg`: supplied SVG with its viewport cropped to the artwork; preferred for website logos and structured data.
- `vayuthon-logo.png`: 600 px transparent raster for email and other raster-only clients.
- `vayuthon-logo.webp`: compact 600 px raster alternative.
- `favicon.png`: square, white-backed browser icon using the supplied wordmark.

`frontend/public/vayuthon-logo.png` is a compatibility copy of the new PNG. Existing hosted email templates reference this URL, so keep it available.

Keep the artwork proportions and colors. Use a light backing on dark surfaces; do not invert the logo colors. Source files remain outside the public directory to avoid shipping unused large exports.
