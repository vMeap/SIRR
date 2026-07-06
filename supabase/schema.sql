-- SIRR - esquema base para Supabase
-- Ejecutar en Supabase SQL Editor antes de iniciar la plataforma con credenciales.

create table if not exists public.containers (
  id text primary key,
  name text not null,
  comuna text not null default 'Valparaiso',
  sector text not null,
  lat double precision not null,
  lng double precision not null,
  capacity_kg numeric(8,2) not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.containers
  add column if not exists comuna text not null default 'Valparaiso';

create table if not exists public.readings (
  id bigint generated always as identity primary key,
  container_id text not null references public.containers(id) on delete cascade,
  fill_level integer not null check (fill_level between 0 and 100),
  temperature numeric(5,2) not null,
  weight_kg numeric(8,2) not null,
  battery integer not null check (battery between 0 and 100),
  status text not null check (status in ('NORMAL', 'ALERTA', 'CRITICO')),
  source text not null default 'api',
  created_at timestamptz not null default now()
);

create index if not exists readings_container_created_idx
  on public.readings (container_id, created_at desc);

create index if not exists readings_status_created_idx
  on public.readings (status, created_at desc);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists containers_touch_updated_at on public.containers;

create trigger containers_touch_updated_at
before update on public.containers
for each row
execute function public.touch_updated_at();

-- RLS queda desactivado para la demo backend-servidor.
-- Si se expone Supabase directo al navegador, activar RLS y crear policies.
alter table public.containers disable row level security;
alter table public.readings disable row level security;
