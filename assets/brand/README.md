# VAYUTHON brand assets

`source/` preserves the supplied Logo v2, Logo v3, and Logo v4 exports unchanged. Logo v4 is the active version; v2 and v3 are retained for reference. The active web assets are derived from the v4 SVG.

Website assets live in `frontend/public/brand/`:

- `vayuthon-logo.svg`: supplied SVG with its viewport cropped to the artwork; preferred for website logos and structured data.
- `vayuthon-logo.png`: 600 px transparent raster for email and other raster-only clients.
- `vayuthon-logo.webp`: compact 600 px raster alternative.
- `favicon.png`: square, white-backed browser icon using the supplied wordmark.

`frontend/public/vayuthon-logo.png` is a compatibility copy of the new PNG. Existing hosted email templates reference this URL, so keep it available.

Keep the artwork proportions and colors. Use a light backing on dark surfaces; do not invert the logo colors. Source files remain outside the public directory to avoid shipping unused large exports.
