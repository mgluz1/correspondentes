create table if not exists gelic_records (
 id serial primary key, name text not null, number varchar(15) not null,
 entered date not null, done date, version integer not null default 1,
 unique(number,entered)
);
create unique index if not exists gelic_process on gelic_records(number) where length(number)=15;
create table if not exists gelic_history (
 id serial primary key, actor text not null, action text not null,
 previous jsonb, current_row jsonb, at timestamptz not null default now()
);
create table if not exists gelic_contracts (
 id serial primary key,
 kind text not null check (kind in ('contrato','aditivo','convenio')),
 process text not null default '', modality text not null default '',
 number text not null, party text not null, object text not null default '',
 value numeric(14,2), value_note text not null default '',
 starts date, ends date, term_note text not null default '',
 cnpj text not null default '', manager text not null default '',
 opened date, signed date,
 version integer not null default 1,
 unique(kind, process, number, party)
);
create table if not exists gelic_users (
 id serial primary key,
 email text not null unique check (email = lower(email)),
 name text not null,
 role text not null check (role in ('admin','analista')),
 password_hash text,
 setup_hash text, setup_expires timestamptz,
 active boolean not null default true,
 failed integer not null default 0, locked_until timestamptz,
 created timestamptz not null default now()
);
create table if not exists gelic_sessions (
 id text primary key,
 user_id integer not null references gelic_users(id) on delete cascade,
 expires timestamptz not null,
 created timestamptz not null default now()
);
create index if not exists gelic_sessions_user on gelic_sessions(user_id);
create table if not exists gelic_requests (
 id serial primary key,
 protocol text not null unique,
 kind text not null check (kind in ('empresa','municipio','outra')),
 name text not null, cnpj text not null, city text not null default '',
 rep_name text not null, rep_role text not null default '',
 rep_email text not null, rep_phone text not null default '',
 sei text not null check (sei in ('tem','vai')),
 status text not null default 'recebida',
 ip_hash text not null default '',
 created timestamptz not null default now()
);
create unique index if not exists gelic_requests_open on gelic_requests(cnpj)
 where status in ('recebida','em_analise','com_pendencias','conferida','encaminhada');
create index if not exists gelic_requests_ip on gelic_requests(ip_hash, created);

-- Acompanhamento interno das solicitações (painel): responsável, processo SEI, conclusão, observações e trilha.
alter table gelic_requests add column if not exists version int not null default 1;
alter table gelic_requests add column if not exists updated timestamptz not null default now();
alter table gelic_requests add column if not exists owner text not null default '';
alter table gelic_requests add column if not exists sei_process text not null default '';
alter table gelic_requests add column if not exists concluded date;
alter table gelic_requests add column if not exists note text not null default '';
create table if not exists gelic_request_events (
 id serial primary key,
 request_id int not null references gelic_requests(id) on delete cascade,
 actor text not null,
 action text not null,
 detail text not null default '',
 at timestamptz not null default now()
);
create index if not exists gelic_request_events_request on gelic_request_events(request_id, at);
