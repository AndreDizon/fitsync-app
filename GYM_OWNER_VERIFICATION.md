# Gym owner verification

Gym creation now requires approved ownership evidence. Anyone can still join gyms under each gym’s joining policy. Existing gyms and their memberships are preserved.

## Activate

1. Sign up and verify the FitSync account `cardizon.student@ua.edu.ph` first.
2. In Supabase SQL Editor, run [20261201_gym_owner_verification.sql](backend/migrations/20261201_gym_owner_verification.sql) after the gym v14 migration. The migration stops without changing anything if the verified root account is missing.
3. Deploy the accompanying frontend and backend changes together. No new environment variables are required. The existing account-deletion service-role configuration remains necessary.
4. Sign in with the root account, open Social → Gyms, and choose **Open management** in **Owner verification & access**.

The root account is bound to its verified Supabase Auth user ID during setup. Editing profile metadata or changing another account’s displayed email cannot grant this role. Only the root can appoint or remove other platform administrators. If that Auth account is deleted, restoring root access requires a trusted database administrator; the UI cannot replace it.

## Roles and workflow

| Role | Platform permissions |
| --- | --- |
| Signed-in user | Join gyms; submit business evidence; see their own review status |
| Verified gym owner | Create multiple gyms after approval |
| Platform admin | Review private evidence, approve/reject requests, revoke future creation access, create gyms |
| Root admin | All platform-admin permissions, plus remove platform-admin permissions and delete gym communities |

These roles are separate from each gym’s admin, staff and member roles. Verification does not promote anyone inside an existing gym.

Applicants provide their registered business name/address and at least one public HTTPS registration-record link or supporting document. Up to three PDF/JPEG/PNG/WebP files are accepted, with a combined 3 MB upload limit. They should redact unrelated sensitive details. Public links are opened by reviewers, not automatically fetched by the backend.

Requests start pending. An administrator reviews the evidence and records a reason before approving or rejecting. Rejected applicants may submit again. Revoking approval prevents future gym creation; it does not delete gyms. The review compares the submission timestamp to prevent approval of a changed submission.

Approval is a manual administrative decision, not automatic verification against a government registry, professional certification or proof that every subsequently created gym is a separate registered business. Reviewers must check that the record connects the applicant to the actual gym owner or authorized operator.

## Evidence and enforcement

- Evidence uses the private `gym-owner-evidence` Storage bucket. RLS permits only the applicant or platform administrators to read submitted files. Signed download links expire after two minutes.
- Submitted files cannot be edited or removed by applicants. Failed, unattached uploads can be cleaned up. No evidence is shared through normal gym membership.
- A database trigger enforces creation permission across all gym-insert paths, including calls made outside the UI.
- Reviews and administrator changes produce private audit records. Review tables have status/date filters and pagination; only the root sees administrator management.
- Account deletion/data reset removes the account’s evidence files and verification application. Reset preserves platform-administrator access but requires ordinary owners to apply again. Auth account deletion removes its platform role through foreign-key cleanup.
- Until the migration is installed, creation controls fail closed and explain the missing setup. Existing gym use remains available.

The migration and application changes must both be deployed before this flow is active in production.

## Dedicated management workspace

The lobby's administrator card opens a separate workspace. **Back to gyms** returns to gym selection. The lobby and its joining/creation controls are hidden while this workspace is open.

Run [20261201_gym_platform_management.sql](backend/migrations/20261201_gym_platform_management.sql) **after** the owner-verification migration to enable the new root controls. Deploy the frontend and backend together. This migration adds an audited root-only RPC; it does not remove existing accounts, gyms or memberships during setup.

- **Owner requests:** available to platform admins and the root; review evidence, approve/reject requests and revoke future creation access.
- **Manage admins:** the root administrator can appoint and remove platform administrators. The root account is protected, and gym membership roles remain unchanged.
- **Gym owners:** root only; permanently delete a gym and its related records. Requires the current gym name, a reason and a final confirmation. Personal FitSync accounts and other gyms remain intact.

Every table has a UTC date filter and bottom pagination (10 records per page). Gym deletions record the actor, affected user, gym ID/name and reason in the private verification audit. Root-only authorization runs inside PostgreSQL for listing and mutations, including direct RPC calls. The root account cannot lose its administrator role through these controls.

## Restricted root-management scope

For existing installations, run [20261201_gym_platform_management_scope.sql](backend/migrations/20261201_gym_platform_management_scope.sql) after the two earlier verification/management migrations. This update removes individual membership listing/removal and admin appointment from the platform RPCs. Setup does not delete any records. Root management supports admin demotion and deletion of an owner?s selected gym; owner verification remains available. Deploy the frontend and backend together.

Apply [20261201_gym_platform_role_appointment.sql](backend/migrations/20261201_gym_platform_role_appointment.sql) after the scope migration to enable **Add admin**. The root administrator enters the email of an existing verified FitSync account. The new administrator receives the existing platform role for reviewing gym owner requests, and the appointment is recorded in the private audit.
