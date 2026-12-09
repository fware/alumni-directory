-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Run it BEFORE merging the code that uses it.
-- Adds an optional "Information Link" to each listing: a public web page,
-- YouTube video, social media post, presentation, etc. that explains the
-- business or the alum's work there, so they can share it without listing
-- a phone number or email address.

alter table public.businesses
  add column if not exists info_url text;

-- Only allow ordinary web links (http:// or https://)
alter table public.businesses
  drop constraint if exists businesses_info_url_is_web_link;
alter table public.businesses
  add constraint businesses_info_url_is_web_link
  check (info_url is null or info_url ~* '^https?://');

-- Confirm the result (should show one row: info_url, text)
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'businesses' and column_name = 'info_url';
