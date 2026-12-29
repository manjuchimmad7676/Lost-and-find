create table items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('lost','found')),
  title text not null,
  description text not null,
  place text not null,
  lat double precision,
  lng double precision,
  name text not null,
  email text not null,
  phone text not null,
  image_url text,
  created_at timestamptz not null default now()
);
-- No policies: only the backend (service key) can read or write.
alter table items enable row level security;
insert into storage.buckets (id, name, public) values ('items','items',true);
