# VAYUTHON brand assets

`source/` preserves the supplied Logo v2, Logo v3, Logo v4, and Logo v5 exports unchanged. Logo v5 is the active version; v2, v3, and v4 are retained for reference. The active web assets are derived from the v5 SVG.

Website assets live in `frontend/public/brand/`:

- `vayuthon-logo.svg`: supplied SVG with its viewport cropped to the artwork; preferred for website logos and structured data.
- `vayuthon-logo.png`: 600 px transparent raster for email and other raster-only clients.
- `vayuthon-logo.webp`: compact 600 px raster alternative.
- `favicon.png`: square, white-backed browser icon using the supplied wordmark.

`frontend/public/vayuthon-logo.png` is a compatibility copy of the new PNG. Existing hosted email templates reference this URL, so keep it available.

Keep the artwork proportions and colors. Use a light backing on dark surfaces; do not invert the logo colors. Source files remain outside the public directory to avoid shipping unused large exports.


## Open Graph images

The active social cards are `frontend/public/brand/og-*-v2.png` (1200 × 630): home, prizes, schedule, venue, FAQ, and campus/community. They embed the actual VAYUTHON, GenMitra, and Chalapathi University logo PNGs on white backings, preserving brand colors and proportions. The university artwork is labeled EVENT VENUE; the organizer artwork is labeled ORGANIZED BY. The university logo viewport trims empty margins without altering its source file. Names are not substituted with typed wordmarks. The previous PNGs remain available for existing links.

Editable, self-contained SVG sources are in `assets/brand/og/`. Regenerate all cards from any working directory with:

```sh
node /path/to/vayuthon/frontend/scripts/generate-og-images.mjs
```

The generator uses the project's Playwright/Chromium and shared event data. It needs no external image or font service. After changing dates, fees, or artwork, regenerate and rebuild the frontend. Versioned image URLs help avoid stale social preview caches, although platforms can still require a fresh scrape.
