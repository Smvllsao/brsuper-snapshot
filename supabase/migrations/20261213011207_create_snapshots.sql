-- Snapshot metadata. File bytes are stored in the private Storage bucket.
create table if not exists public.snapshots (
  id uuid primary key default gen_random_uuid(),
  name varchar(120) not null,
  source_url text not null,
  source_host varchar(255) not null,
  captured_at timestamptz not null,
  extractor_version varchar(32) not null,
  status text not null default 'pending'
    check (status in ('pending', 'ready', 'failed')),
  html_path text not null unique,
  manifest_path text unique,
  html_bytes bigint not null
    check (html_bytes > 0 and html_bytes <= 26214400),
  manifest_bytes bigint
    check (manifest_bytes is null or (manifest_bytes > 0 and manifest_bytes <= 26214400)),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists snapshots_created_at_idx
  on public.snapshots (created_at desc);

create index if not exists snapshots_source_host_idx
  on public.snapshots (source_host);

create index if not exists snapshots_status_idx
  on public.snapshots (status);

alter table public.snapshots enable row level security;

-- Only the trusted Vercel server can access this table through the Data API.
revoke all on table public.snapshots from anon, authenticated;
grant all privileges on table public.snapshots to service_role;
