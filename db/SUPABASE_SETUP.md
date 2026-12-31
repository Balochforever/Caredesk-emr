# Supabase setup for CareDesk EMR

This setup is for the `stage-6-auth-database` branch. Do not merge this branch into `main` during development.

## Important security notes

- Use fictional/test patient records during development.
- Never put a Supabase secret/service-role key in browser code, GitHub, screenshots, or chat.
- The browser may use only the Project URL and publishable key.
- Keep public sign-up disabled. Staff accounts must be provisioned by an administrator.
- RLS policies are required; a publishable key is not a secret and must never be treated as authorization.
- The first administrator is bootstrapped manually in the Supabase dashboard and SQL Editor. Do not create an admin account by enabling public sign-up.

## Apply the Auth/RLS migration

1. Open the Supabase project.
2. Open **SQL Editor** and create a new query.
3. Copy all contents of `db/supabase-auth-rls.sql` from this branch.
4. Run it. It is designed to be safe to re-run.
5. Confirm the query reports success.

This migration links CareDesk staff records to Supabase Auth users through `staff_users.auth_user_id`, adds helper functions, and installs RLS policies. Active staff can access clinic records. Only admins can manage staff profiles and read audit logs. No anonymous access policies are created.

## Create the first administrator

Do this only after applying the migration:

1. In Supabase, open **Authentication → Users**.
2. Choose **Add user** (or **Create user**).
3. Enter the administrator's own email and a strong password. Confirm the email if the dashboard offers that option.
4. Save the user.
5. Copy the user's UUID from the Users list. This UUID is not a password or API secret, but do not publish it unnecessarily.
6. Open **SQL Editor** and run the following query after replacing the three example values. Use the exact Auth user UUID and the administrator's name/email.

```sql
INSERT INTO public.staff_users (auth_user_id, full_name, email, role, is_active, must_change_password)
VALUES (
  'REPLACE-WITH-AUTH-USER-UUID',
  'Clinic Administrator',
  'admin@example.com',
  'admin',
  TRUE,
  FALSE
);
```

The email must match the Supabase Auth user's email. Do not add a password hash; Supabase Auth manages passwords.

## Project connection settings

Find these values in the Supabase project dashboard:

- **Project URL**
- **Publishable key** (older projects may label this as the anon/public key)

These two values can be configured in the frontend because RLS protects the database. Never use the secret/service-role key in frontend code.

The database connection string is not needed for the browser. Do not paste it into GitHub or chat.

## Current implementation status

This file documents the intended secure bootstrap. The existing OPD/Endoscopy/Prescription UI still uses browser localStorage until the API integration work is completed and tested. Do not treat the application as multi-device or production-ready yet.
