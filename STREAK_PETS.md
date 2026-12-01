# Streak pets

Open **Sync the fox → Streak pet** to enter the companion lobby.

## Activate account saving

1. In Supabase SQL Editor, run `backend/migrations/20261201_streak_pets.sql` after the existing progress and daily-plan migrations.
2. Keep the existing `SUPABASE_SERVICE_ROLE_KEY` configured in the **backend only**. Completion points use that key; it must never be a `NEXT_PUBLIC_` variable.
3. Deploy the frontend and backend together, then refresh the lobby.

The migration is included in the repository; it has not been applied to the live database by this change.

## Points and levels

- One recorded app-visit day: **0.5 points**, including the first hatch day. Multiple visits that day do not add more points.
- Each saved completed workout or nutrition task: **0.2 points**.
- Each checked water-log slot: **0.2 points**. The eight daily slots count separately.
- A pet starts at **level 1**. Every whole point adds a level: `1 + floor(points)`.
- Points go to the active companion. Switching pets preserves their individual levels.
- Undoing and checking the same task or water slot again does not award it twice. Unsynced activity earns credit when saved; future-dated activity waits until that date.
- Completions already present before the first hatch are baselined and earn no retroactive points. Past visits before that hatch also earn no points.
- Breaking a streak does not remove earned points or levels. Deleting account data resets companions along with progress.

The database stores integer tenths (5 = 0.5 points, 2 = 0.2 points) to avoid floating-point drift. Event keys are deduplicated per account; pet changes and credits lock the account's lobby row to serialize updates.

## Eggs and evolution

Choose Fire (Ember), Nature (Sprout), or Water (Ripple). The first egg is free to hatch. A sparkle reveal introduces its first form.

| Level | Form |
| --- | --- |
| 1–14 | Stage 1 |
| 15–29 | Stage 2 |
| 30–59 | Stage 3 |
| 60+ | Stage 4 |

The second egg unlocks when the first pet reaches level 100. The third unlocks when both previously hatched pets reach level 100. Levels continue past 100 without another form change.

The supplied GIFs are preserved in `frontend/public/mascot/pets`. Matching PNG first frames are used when reduced motion is enabled. Fire uses the Ember/Flare/Blaze/Inferno sequence; Nature progresses from the small sprout creature to the large antlered form; Water progresses from the small creature to the crowned form.

## Validation

Run `node scripts/check-streak-pets.cjs` for the isolated SQL points, deduplication, level-unlock, access and reset checks. Run `npm run typecheck` for both workspaces. Browser fixtures additionally covered hatching, locked eggs, reduced motion and 320–1440px layouts; they do not replace a live Supabase deployment check.

## Element habitats and companion attributes

The active companion has an illustrated habitat, a short fictional lore and three cosmetic stats: Health, Stamina and Spirit. These do not measure user health or introduce damage, energy limits or extra rewards. Base values at level 1 are Fire 24/18/28, Nature 28/24/18 and Water 18/28/24; each attribute increases by 2 per earned level, including levels above 100. Existing server-owned leveling and rewards are unchanged. Nursery and evolution preview images are still PNGs; the active companion and hatch reveal retain animation.

Habitat images: `frontend/public/mascot/pets/habitat-{fire,nature,water}.webp`. Generated with the built-in image-generation tool, then cropped from the three-panel source and optimized as 720 px WebP images. Art direction: soft, charming 3D storybook environments, no text or creatures, empty foreground clearing; Fire: peach sunrise volcanic garden, rounded terracotta rocks, gentle volcano and warm golden grass; Nature: pastel forest glade with leafy trees, ferns, flowers and sunbeams; Water: turquoise lagoon with smooth stones, waterfalls and clouds. Consistent eye-level camera and gentle lighting.
