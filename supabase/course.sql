create table if not exists public.course_enrolments (id uuid primary key default gen_random_uuid(), session_id text unique not null, email text, product text not null, created_at timestamptz not null default now());
create table if not exists public.course_attempts (id uuid primary key default gen_random_uuid(), session_id text not null, name text, score int not null, total int not null, passed boolean not null, created_at timestamptz not null default now());
create table if not exists public.course_certificates (code text primary key, session_id text unique not null, name text not null, course text not null, level text not null, score int not null, issued_at timestamptz not null default now());
alter table public.course_enrolments enable row level security;
alter table public.course_attempts enable row level security;
alter table public.course_certificates enable row level security;
