# IndexNow

IndexNow tells participating search engines which public pages changed. It does not guarantee crawling or indexing. The key text file in `frontend/public/` proves control of the website and is published with Astro's static build.

## After updating public pages

Run these commands from the repository root:

```sh
pnpm build:frontend
pnpm indexnow /leaderboard/ /colleges/
```

The second command previews the URLs without making network requests. Replace the example paths with the pages you changed. Deploy the frontend through the normal production release process, then run:

```sh
pnpm indexnow --submit /leaderboard/ /colleges/
```

The submission command first checks the live key and each live page. It stops if the key is missing, a URL redirects, or a page has a different canonical URL or is marked noindex. Run it only after the updated production deployment is available; a successful page check cannot prove that the latest content was deployed.

Use `--all` instead of page paths only when all public pages changed. This reads the built sitemap and checks each generated page. Do not resubmit unchanged pages routinely. Builds, local development and preview deployments never submit automatically.

For a removed public page, remove it from the sitemap, deploy its removal, and use:

```sh
pnpm indexnow --deleted --submit /old-page/
```

The live URL must return 404 or 410. Do not include participant links, tokens, query parameters, dashboard or admin pages. Removed URLs are explicit because they are no longer in the current sitemap.

## Results

- HTTP 200: notification received.
- HTTP 202: received; key validation is pending.
- HTTP 403: key verification failed; check the deployed key file.
- HTTP 429: rate limited; the command briefly retries, then asks you to retry later.

Temporary HTTP errors retry at most twice. Longer Retry-After delays stop the command. Network timeouts stop with an error; rerun later. Check Bing Webmaster Tools for receipt and indexing status. A submission failure does not affect the deployed website.

No browser code, backend endpoint or database migration is needed. When a production deployment pipeline is added, invoke this command with the changed URLs after the deployment succeeds.

Protocol: https://www.indexnow.org/documentation

## Check all pages before and after release

```sh
pnpm build:frontend
pnpm --filter vayuthon-frontend check:seo
pnpm --filter vayuthon-frontend check:seo:live
```

The build check inventories every generated HTML route. The live check checks the production responses for all public and excluded routes, including redirects and a nonexistent URL. Run it after deployment to catch differences between the local indexing policy and production. The credential verification tool is intentionally noindex and excluded from IndexNow submissions.
