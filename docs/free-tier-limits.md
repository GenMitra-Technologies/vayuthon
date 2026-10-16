# VAYUTHON V2 — Free-Tier Infrastructure Limits & Capacity Planning

## 1. Cloudflare Workers Free Tier

| Metric | Plan Limit | V2 Operational Usage | Design Margin |
| :--- | :--- | :--- | :--- |
| **Requests per Day** | 100,000 requests / day | ~5,000 – 15,000 on peak registration days | **6.6x safety buffer** |
| **CPU Time per Request** | 10 ms CPU time | < 1.5 ms for typical Hono routing & JSON validation | **6.6x safety buffer** |
| **Memory per Request** | 128 MB | ~15 – 25 MB | **5x safety buffer** |
| **Max Script Size** | 1 MB (compressed) | < 250 KB bundled | **4x safety buffer** |

> **Architectural Mitigation**: Public landing page assets, CSS, images, and static event data are served entirely via Cloudflare Pages CDN. The Worker API is only invoked for dynamic actions (registration submission, payment order creation, webhook verification, and admin actions), preventing static asset traffic from consuming Worker requests.

---

## 2. Cloudflare Pages Free Tier

| Metric | Plan Limit | V2 Operational Usage | Design Margin |
| :--- | :--- | :--- | :--- |
| **Bandwidth / Requests** | Unlimited | Unmetered global edge delivery | **No quota limit** |
| **Monthly Builds** | 500 builds / month | ~10 – 20 builds during deployment | **25x safety buffer** |
| **Max Asset Size** | 25 MB per file | Largest asset < 500 KB (optimized SVGs & WebPs) | **50x safety buffer** |
| **Total Files per Project** | 20,000 files | ~40 static output files | **500x safety buffer** |

---

## 3. Supabase Free Tier

| Metric | Plan Limit | V2 Operational Usage | Design Margin |
| :--- | :--- | :--- | :--- |
| **Database Storage** | 500 MB PostgreSQL | Expected ~5 – 15 MB for 500 teams (2,500 participants + audit logs) | **33x safety buffer** |
| **Egress Bandwidth** | 2 GB / month | ~150 – 300 MB JSON data transfer | **6.6x safety buffer** |
| **Monthly Active Users (Auth)** | 50,000 MAU | Expected < 2,000 captain logins | **25x safety buffer** |
| **Database Connections** | Direct: 60 / Pooler: 500 | Worker uses REST/HTTP Data API (connectionless) | **Zero connection exhaustion** |
| **Auto-Pause Inactivity Rule** | Paused after 7 days without queries | Automated cron health ping scheduled daily | **Prevents pause** |

---

## 4. Payment Gateways (Razorpay & Cashfree)

| Feature | Razorpay Standard | Cashfree Payments |
| :--- | :--- | :--- |
| **Account Setup Fee** | ₹0 (Free) | ₹0 (Free) |
| **Sandbox Environment** | 100% Free, mock cards & UPI | 100% Free simulator & test cards |
| **Domestic Transaction Fee** | ~2% + GST per successful settlement | ~1.95% + GST per successful settlement |
| **Webhook Delivery** | Included, automated retries with exponential backoff | Included, automated retries with HMAC SHA-256 |

---

## 5. Summary & Operational Safety Guidelines

1. **Burst Registration Traffic**: The combination of Cloudflare Edge caching + connectionless Supabase Data API guarantees that sudden spikes of hundreds of concurrent students registering will not exhaust connection pools.
2. **Double-Submission Prevention**: Database unique constraints on `(team_name)` and `(edition_id, email)` reject concurrent race conditions cleanly.
3. **Webhook Idempotency**: Payment transaction records are keyed on `provider_ref` / `order_id`, ensuring repeat webhook delivery cannot double-credit a team.
