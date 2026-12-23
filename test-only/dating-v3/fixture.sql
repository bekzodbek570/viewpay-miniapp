create role anon; create role authenticated; create role service_role;
create table public.dating_profiles(
 telegram_id text primary key, telegram_username text, display_name text, age integer, gender text, city text, bio text,
 looking_for text, is_active boolean, is_spam boolean default false, language text, marriage_timing text, country text, region text,
 district text, family_status text, birthplace text, birth_date date, profile_for text, owner_consent boolean, photo_url text,
 height_cm integer, weight_kg integer, children_count integer, education text, occupation text, religion text, madhhab text, prayer text, hijab text, interests text
);
