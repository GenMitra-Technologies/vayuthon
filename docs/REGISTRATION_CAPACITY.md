# Squad registration capacity

Set **Admin → Event Config → Squad registration limit → Maximum confirmed squads** and save. For example, setting 150 displays “Registration closes at 150 confirmed squads” with the current number of remaining places. A blank setting disables the limit. No limit is enabled by default.

Only squads whose status is `confirmed` or `checked_in` count. Pending payments do not count. Existing confirmed squads, including fee-exempt squads, retain their places. Lowering the setting never removes members or squads.

When the count reaches the limit, public and spot registrations and new online checkout attempts are blocked. Orders/payments already in progress are honored, so the final confirmed count may exceed the cutoff. This is a registration cutoff, not a hard ceiling that rejects successful payments. No automatic refunds or selection process are introduced.

The homepage refreshes capacity on load, on focus, and every 30 seconds while visible. The registration form checks on load and focus. API checks and a database INSERT trigger enforce the cutoff independently of the UI. The trigger serializes competing immediate-confirmation inserts per edition. Existing payment confirmations remain unchanged.

Apply `supabase/migrations/20261105162040_squad_registration_capacity.sql` before deploying the backend and frontend. It adds a nullable positive integer setting, an index for confirmed-squad counts, and an invoker-security trigger with no callable anon/authenticated function permission. There is no need to update existing event rows to enable the feature; the administrator opts in afterward.
