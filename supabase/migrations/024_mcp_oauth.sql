-- The Roam connector (28 Nov 2026): Claude signs in to Roam with OAuth and plans trips as you.
-- Clients register themselves (OAuth dynamic client registration), a sign-in gives a one-time
-- code, and the code becomes an access token and a refresh token. Only hashes are stored.
-- Server-only tables: RLS on, no policies, so only the service role reads or writes them.

create table if not exists public.mcp_clients (
  id            text primary key,
  name          text,
  redirect_uris text[] not null,
  created_at    timestamptz not null default now()
);

create table if not exists public.mcp_codes (
  code_hash       text primary key,
  client_id       text not null references public.mcp_clients(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  redirect_uri    text not null,
  code_challenge  text not null,
  expires_at      timestamptz not null,
  created_at      timestamptz not null default now()
);

create table if not exists public.mcp_tokens (
  token_hash  text primary key,
  kind        text not null check (kind in ('access', 'refresh')),
  client_id   text not null references public.mcp_clients(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists mcp_tokens_user_idx on public.mcp_tokens (user_id);

alter table public.mcp_clients enable row level security;
alter table public.mcp_codes   enable row level security;
alter table public.mcp_tokens  enable row level security;
