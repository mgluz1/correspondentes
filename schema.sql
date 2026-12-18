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
