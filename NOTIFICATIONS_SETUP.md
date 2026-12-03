# FitSync notifications

## Enable social activity notifications

After the existing Social and Progress migrations, run the entire
[`20261118_notifications.sql`](backend/migrations/20261118_notifications.sql)
in the Supabase SQL Editor. It is safe to rerun this migration. It creates a
private recipient-scoped notification table and insert triggers for hearts and
comments. It does not delete existing posts or change their cleanup schedule.

Only new activity after installation generates social notifications. Self-likes
and self-comments do not notify the author. Repeated unlike/like toggles by the
same person on the same post do not create repeated notifications. Following a
social notification clears the alerts for that post. Viewing an owned post in
the feed clears its like alerts; opening its comments clears comment alerts.
Later activity can notify again, while older activity already viewed stays
suppressed on this device. Deleted or
expired posts cannot be opened through notification links.

The signed-in API returns at most 200 social events from the last 30 days, with
row-level security restricting access to the recipient. Notification previews
do not contain comment text. Test with two separate signed-in accounts: one
posts, the other likes or comments, then the author checks the bell.

## In-app reminders

- Workout start: up to 15 minutes before the first scheduled exercise.
- Exercises, food entries and water: a 15-minute window beginning at their saved
  time. Completed entries are skipped; old reminders are not backfilled.
- Achievements: saved, unlocked milestones that have not been claimed.
- Streak: 8:00–8:14 PM in the selected timezone, if yesterday was visited and
  today has not been visited. Hidden tabs no longer count as app visits.

Checks run once a minute while the app is open and when it regains focus or
connectivity. Reminder IDs prevent repeated alerts for the same scheduled entry,
time and date. Clearing an alert keeps its deduplication ID. Changing a scheduled
time creates a new reminder. Opening an older reminder selects its saved date.

Settings has separate controls for all eight categories. Preferences, read state,
and up to 200 inbox entries are stored per account on this device; they do not
sync across devices. Sign-out clears private notification copies. Social events
remain available on the account feed until their linked post is deleted or the
30-day query window passes.

## Device alerts

In **Settings → Notifications**, choose **Enable device alerts**. Only this action
requests browser permission. Denial leaves the in-app inbox working. The user can
turn device delivery off without disabling the inbox or individual categories.

HTTPS (or localhost) and browser support are required. A separate notification
service worker handles mobile-compatible alerts and click navigation without
replacing the exercise offline worker. iOS support depends on browser/home-screen
installation requirements. Browsers may throttle or suspend background tabs.

## Android closed-app test

1. Apply [20261202_android_push_test.sql](backend/migrations/20261202_android_push_test.sql) in Supabase. It limits test requests to one per account per minute.
2. Generate a VAPID key pair with `node -e "console.log(require('web-push').generateVAPIDKeys())"`. Add the values as `WEB_PUSH_PUBLIC_KEY` and `WEB_PUSH_PRIVATE_KEY` in the **backend** deployment environment and redeploy. Keep the private key out of source control.
3. On a real Android phone, open the deployed FitSync app in Chrome, sign in, then go to **Settings → Notifications → Enable device alerts**. Allow Chrome's notification prompt.
4. Tap **Send test notification**, wait for FitSync to confirm it was scheduled, then close FitSync and lock the phone. Keep the phone online. The backend sends the test about 25 seconds after scheduling. Case 60 passes if the phone displays **FitSync test notification** before you reopen the app. Tap it to verify FitSync opens.

The test uses one server request with a short delay. The backend uses the
browser subscription for that send only.

## December 4 Android closed-app pilot

The pilot runs from midnight on December 4, 2026, up to midnight on December 5, Philippine time. Enrollment is available
from **Settings → Notifications → Enable closed-app alerts today** after
allowing device alerts in Android Chrome. One browser is enrolled per account.
Use **Update today’s alerts** to apply changes to the category switches and
**Stop closed-app alerts** to remove the enrollment. Plan changes reach the
queue when the plan successfully syncs to the account. Enroll again on December 4 if you participated in the previous pilot.

Apply [20261202_android_push_pilot.sql](backend/migrations/20261202_android_push_pilot.sql)
after the daily plan, social, and gym migrations. Rerun it if the earlier pilot was set up so Supabase uses the new dates. The backend uses its existing
Supabase service key and VAPID keys. Enable Supabase Cron and `pg_net`, and add
two secrets in Supabase Vault:

- `fitsync_android_pilot_dispatch_url` contains the backend URL ending in
  `/api/notifications/android-pilot/dispatch`.
- `fitsync_android_pilot_cron_secret` matches the backend's `CRON_SECRET`.

Once the frontend and backend are deployed, run this SQL in the Supabase SQL
Editor to schedule the December 4 job even if the previous job already unscheduled itself. Supabase documents [Cron jobs](https://supabase.com/docs/guides/cron/quickstart)
and [Vault-backed HTTP calls](https://supabase.com/docs/guides/functions/schedule-functions).

```sql
select cron.schedule('fitsync-android-push-pilot', '* * * * *', $cron$
do $task$
begin
  if now() >= timestamptz '2026-12-05 00:00:00+08' then
    delete from public.android_push_pilot_devices;
    perform cron.unschedule('fitsync-android-push-pilot');
  elsif now() >= timestamptz '2026-12-04 00:00:00+08' and exists (
    select 1 from public.android_push_pilot_queue
    where not claimed and due_at between now() - interval '5 minutes' and now()
  ) then
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'fitsync_android_pilot_dispatch_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fitsync_android_pilot_cron_secret')
      ),
      timeout_milliseconds := 30000
    );
  end if;
end
$task$;
$cron$)
where now() < timestamptz '2026-12-05 00:00:00+08';
```

Each dispatch claims up to 25 due alerts and skips alerts more than five minutes
old. A claimed alert gets one send attempt. At midnight the job removes pilot
enrollments and their queued alerts, then unschedules itself. The dispatcher and
Android worker also enforce the deadline.
