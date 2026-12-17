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
