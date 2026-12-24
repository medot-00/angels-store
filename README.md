# Angels store system

Stock and accounts system for the Angels store.

Step 1: access test. `index.html` reads one row from Supabase to check that the store can reach the database.

Security rules:
- Only the Supabase publishable (anon) key goes in this repository. Row Level Security protects the data.
- Never commit a service_role or secret key, or a `.env` file. If one is ever pushed by mistake, replace it in Supabase at once.
