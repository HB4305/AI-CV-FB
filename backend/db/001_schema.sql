-- Everything the app keeps. Safe to run again: it only creates what is missing.
-- The tables are in their own schema, which Supabase's public API does not offer, and have row
-- level security without any policy, so only the server's connection can read them.
create schema if not exists app;

-- One uploaded CV: its text, the reviews and the chat. Gone after 30 minutes without use.
create table if not exists app.sessions (
  id_hash text primary key, -- SHA-256 of the cookie, so reading this table opens no session
  data jsonb not null,
  version int not null default 1, -- goes up with every change, so two requests cannot mix
  expires_at timestamptz not null
);

create table if not exists app.rate_limits (
  key text primary key,
  count int not null,
  expires_at timestamptz not null
);

create table if not exists app.neurons (
  day date primary key,
  used int not null
);

create table if not exists app.tallies (
  key text not null,
  field text not null,
  count int not null,
  expires_at timestamptz not null,
  primary key (key, field)
);

-- Reviews and chats for the admin, kept 30 days. No CV text and no IP address.
create table if not exists app.conversations (
  id text primary key,
  reviews jsonb not null,
  turns jsonb not null,
  updated_at timestamptz not null
);
create index if not exists conversations_newest on app.conversations (updated_at desc);
-- The hash of a random cookie, to show the chats of one browser together.
alter table app.conversations add column if not exists visitor text;

create table if not exists app.admins (
  username text primary key,
  password_hash text not null,
  version int not null default 1
);

create table if not exists app.admin_sessions (
  token_hash text primary key,
  username text not null references app.admins on delete cascade,
  version int not null,
  expires_at timestamptz not null
);

-- Every saved prompt is a new row. The newest one is in use.
create table if not exists app.prompts (
  id bigint generated always as identity primary key,
  body text, -- null: back to the prompt in the code
  created_by text not null,
  created_at timestamptz not null
);

alter table app.sessions enable row level security;
alter table app.rate_limits enable row level security;
alter table app.neurons enable row level security;
alter table app.tallies enable row level security;
alter table app.conversations enable row level security;
alter table app.admins enable row level security;
alter table app.admin_sessions enable row level security;
alter table app.prompts enable row level security;
