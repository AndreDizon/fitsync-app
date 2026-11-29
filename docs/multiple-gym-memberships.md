# Multiple gym memberships

Apply `backend/migrations/20261129_gym_groups_v14_multiple_memberships.sql` in the Supabase SQL editor after migrations through v13, before deploying the updated backend.

The migration preserves existing gym data. Memberships and pending requests use `(gym_id, user_id)` keys; ownership is no longer unique per account. The 100-member limit still applies separately to each gym.

The **Your gyms** selector opens each gym with the account's role there. **Join or create another gym** opens discovery and creation without requiring departure from existing gyms. Pending approvals can coexist across gyms.

All gym operations use the v14 RPC with an explicit gym ID. Nested implementation functions inherit a transaction-local scope. Earlier RPCs are private helpers, preventing callers from bypassing the selected gym or staff permissions. Notification reads remain account-wide and their gym links select the destination gym.

Plans, prices, outstanding balances, payments, visits, announcements, chat, bans and roles stay within their gym. Leaving, removal and transfer affect that gym only. Account deletion/data reset still cleans up all memberships and owned gyms.

Validation:

```sh
node scripts/validate-gym-multiple-memberships.mjs
node scripts/validate-gym-api.mjs
```

The database regression runs migrations and real PostgreSQL functions in an isolated PGlite database, including upgrade/reapply, roles, payments, coverage, check-ins, requests, bans, transfers, departures and account cleanup.
