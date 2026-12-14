# VAYUTHON event-day performance rehearsal

## Before the 19 December opening

- Confirm API host, database project and credentials are staging-only. Use fabricated teams, auth accounts, QR passes and uploads. Leave production database, gateway and outbound mail untouched by the load generator.
- Start with the expected busiest arrival-minute load, then repeat with twice that traffic. Include login and pass retrieval, multiple simultaneous QR desks, meal/swag redemption, and a separate deadline-shaped burst of uploads. Test both simulated concurrent devices and real devices on the same venue Wi-Fi.
- Include a duplicated scan from two desks, rejected consent/eligibility, a lost response followed by retry, and a browser that loses connectivity. Record p95 latency, 429 and 5xx counts, successful writes, and duplicate writes. Targets: check-in API p95 below 1 s, no 429s for the planned valid flow, no duplicate check-ins or redemptions.
- On two intended scanner devices on venue Wi-Fi, simulate a stalled or lost response after an isolated test check-in and after a test redemption. Verify staff can recover the lane and confirm the recorded outcome before handing over the item or retrying. Reconcile both devices against one stored write per action. This rehearsal is staging-only; never simulate failures against production.
- Compare Worker request counts and Supabase CPU, connections, locks and slow query fingerprints against baseline. Watch authorized reads and actual writes separately. Cache only public, slow-changing content. Never cache eligibility, login/session revocation, QR admission, payment, or approval decisions.
- Verify all changes with the existing regression suite, including isolated database tests. Only consider compute headroom after load measurements; keep changes reversible and finish verification before the 18 December freeze.
- Keep a restricted roster and exception log for authorized desk staff. If the network fails, send unresolved eligibility or guardian checks to the authorized desk rather than treating an offline result as permission. Reconcile recorded arrivals and redemptions with the system when service returns.

## College search candidate

Production's approved-college substring query planned a sequential scan. In an isolated PostgreSQL-compatible run with 14,711 fabricated rows, three partial trigram indexes (approved-only, on name, normalized name and city) changed selective searches to a bitmap index plan and returned identical rows. Broad searches still used a sequential scan. This is not production latency evidence. Verify against the staging execution plan and review index cost separately before applying any schema change.
