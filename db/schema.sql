-- manybots. Run stats store prompt length. Session recordings store chat separately.
create table if not exists users (
  id text primary key,                 -- Clerk user id
  email text,
  name text,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create table if not exists sessions (
  id text primary key,
  owner_id text not null references users(id),
  agent text not null,
  mode text not null,
  created_at timestamptz not null default now()
);

create table if not exists members (
  session_id text not null references sessions(id) on delete cascade,
  user_id text not null references users(id),
  name text not null,
  role text not null,                  -- owner | editor | viewer
  joined_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

-- One row per agent run, attributed to whoever sent the prompt.
create table if not exists runs (
  id bigserial primary key,
  session_id text not null references sessions(id) on delete cascade,
  user_id text not null references users(id),
  agent text not null,
  mode text not null,
  prompt_chars int not null default 0,
  status text not null default 'running',   -- running | done | error
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  input_tokens bigint not null default 0,
  cached_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost numeric(12,4),
  duration_ms bigint,
  model text,
  tools jsonb not null default '{}'::jsonb,  -- { "Edit": 3, "Shell": 1 }
  files_changed int not null default 0
);

create index if not exists runs_user_started on runs (user_id, started_at desc);
create index if not exists runs_session_status on runs (session_id, status);
create index if not exists members_user on members (user_id);

alter table sessions add column if not exists recording_seq integer not null default 0;

alter table sessions add column if not exists share_id text;

create table if not exists session_events (
  session_id text not null references sessions(id) on delete cascade,
  seq integer not null,
  event jsonb not null,
  primary key (session_id, seq)
);

-- Desktop sign-ins. A user token carries its device id, so signing a device out is a row update.
create table if not exists devices (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  label text not null,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists devices_user on devices (user_id, created_at desc);

-- Invite links stay signed tokens; this row (named by the token's jti) is what lets an owner list and revoke them.
create table if not exists invites (
  id text primary key,
  session_id text not null references sessions(id) on delete cascade,
  role text not null,                  -- editor | viewer
  created_by text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  uses int not null default 0
);
create index if not exists invites_session on invites (session_id, created_at desc);

-- Per-agent token budgets the usage page alerts against. Blank means no limit.
create table if not exists usage_limits (
  user_id text not null references users(id) on delete cascade,
  agent text not null,
  daily_tokens bigint,
  monthly_tokens bigint,
  primary key (user_id, agent)
);
