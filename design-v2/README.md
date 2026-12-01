# VAYUTHON Design V2

An isolated, static design prototype for the VAYUTHON 2026 public homepage. It lives outside the existing Astro application and does not change its routes, styles, assets, or configuration.

The prototype demonstrates the immersive direction: a short animated intro (with Skip), a four chapter orbit that responds to wheel scrolling, touch swipes, arrow keys and chapter tabs, reveal-on-scroll section entrances, and a pull-cord light/dark theme control. Visitors can replay the intro from the footer. Reduced-motion preferences skip the intro and reveal content without entrance motion.

## Preview

Open `index.html` directly in a browser, or run a static server from this directory:

```sh
python3 -m http.server 4322
```

Then visit `http://localhost:4322`.

The register links intentionally point to the existing `/dashboard?action=register` flow when served from the production domain; when previewed locally as a static folder, they remain concept links and may need the production URL.
