-- Confidential organiser-only data. No client-role grants or policies.
create table public.conduct_settings (
  edition_slug text primary key references public.event_config(edition_slug),
  revision integer not null default 0,
  locked boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);
create table public.conduct_rubric_items (
  edition_slug text not null references public.conduct_settings(edition_slug),
  id text not null,
  definition jsonb not null,
  primary key (edition_slug, id)
);
create table public.conduct_reason_codes (
  edition_slug text not null references public.conduct_settings(edition_slug),
  id text not null,
  definition jsonb not null,
  primary key (edition_slug, id)
);
create table public.conduct_marks (
  id uuid primary key,
  edition_slug text not null references public.conduct_settings(edition_slug),
  team_id uuid not null references public.teams(id),
  participant_id uuid references public.participants(id),
  item_id text not null,
  round_id text not null,
  points numeric not null check (points >= 0),
  reason_code text,
  note text not null default '',
  actor text not null,
  source text not null default 'manual' check (source in ('manual','submission_deadline','opening_attendance')),
  automatic_key text,
  replaces uuid unique references public.conduct_marks(id),
  correction_reason text,
  voided_at timestamptz,
  voided_by text,
  void_reason text,
  created_at timestamptz not null default now(),
  foreign key (edition_slug,item_id) references public.conduct_rubric_items(edition_slug,id),
  foreign key (edition_slug,reason_code) references public.conduct_reason_codes(edition_slug,id)
);
create unique index conduct_automatic_once on public.conduct_marks(edition_slug,automatic_key) where automatic_key is not null;
create unique index conduct_active_item on public.conduct_marks(edition_slug,team_id,coalesce(participant_id,'00000000-0000-0000-0000-000000000000'::uuid),item_id,round_id) where voided_at is null;
create index conduct_marks_team on public.conduct_marks(edition_slug,team_id,created_at);
create index conduct_marks_participant on public.conduct_marks(participant_id) where participant_id is not null;
create table public.conduct_audit (
  id bigint generated always as identity primary key,
  edition_slug text not null,
  actor text not null,
  action text not null,
  details jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.conduct_settings enable row level security;
alter table public.conduct_rubric_items enable row level security;
alter table public.conduct_reason_codes enable row level security;
alter table public.conduct_marks enable row level security;
alter table public.conduct_audit enable row level security;
revoke all on public.conduct_settings,public.conduct_rubric_items,public.conduct_reason_codes,public.conduct_marks,public.conduct_audit from public,anon,authenticated;
grant select,insert,update,delete on public.conduct_settings,public.conduct_rubric_items,public.conduct_reason_codes,public.conduct_marks,public.conduct_audit to service_role;
grant usage,select on sequence public.conduct_audit_id_seq to service_role;

-- Service-only, security invoker. A settings row lock serialises configuration,
-- marking and corrections; void-and-replace commits as one transaction.
create function public.write_conduct(p_edition text,p_actor text,p_action text,p_payload jsonb,p_revision integer)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare s public.conduct_settings; m public.conduct_marks; old public.conduct_marks; item jsonb; entry jsonb; v_id uuid;
begin
  insert into public.conduct_settings(edition_slug) values(p_edition) on conflict do nothing;
  select * into strict s from public.conduct_settings where edition_slug=p_edition for update;
  if p_action='mark' then
    v_id := (p_payload->>'id')::uuid;
    select * into m from public.conduct_marks where id=v_id;
    if found then
      if m.edition_slug<>p_edition or m.actor<>p_actor or m.team_id<>(p_payload->>'team_id')::uuid or m.item_id<>p_payload->>'item_id' or m.round_id<>p_payload->>'round_id' or m.points<>(p_payload->>'points')::numeric or m.participant_id is distinct from (p_payload->>'participant_id')::uuid then raise exception 'Submission identifier conflict'; end if;
      return to_jsonb(m);
    end if;
  end if;
  if s.revision<>p_revision then raise exception 'Rubric changed; reload before saving'; end if;
  if p_action='configure' then
    if s.locked then raise exception 'Rubric is locked'; end if;
    update public.conduct_settings set config=p_payload, revision=revision+1,updated_by=p_actor,updated_at=now() where edition_slug=p_edition;
    delete from public.conduct_rubric_items where edition_slug=p_edition;
    delete from public.conduct_reason_codes where edition_slug=p_edition;
    for entry in select value from jsonb_array_elements(p_payload->'items') loop
      insert into public.conduct_rubric_items values(p_edition,entry->>'id',entry);
    end loop;
    for entry in select value from jsonb_array_elements(p_payload->'reasons') loop
      insert into public.conduct_reason_codes values(p_edition,entry->>'id',entry);
    end loop;
  elsif p_action='lock' then
    if s.config='{}'::jsonb then raise exception 'Configure rubric first'; end if;
    update public.conduct_settings set locked=true,revision=revision+1,updated_by=p_actor,updated_at=now() where edition_slug=p_edition;
  elsif p_action='mark' then
    if not s.locked then raise exception 'Lock rubric before recording marks'; end if;
    select definition into strict item from public.conduct_rubric_items where edition_slug=p_edition and id=p_payload->>'item_id';
    if (p_payload->>'points')::numeric<0 or (p_payload->>'points')::numeric>(item->>'max')::numeric then raise exception 'Points outside rubric'; end if;
    if not exists(select 1 from jsonb_array_elements(s.config->'rounds') r where r->>'id'=p_payload->>'round_id') then raise exception 'Invalid round'; end if;
    if item->>'mode'='deduct' and (nullif(p_payload->>'reason_code','') is null or length(trim(coalesce(p_payload->>'note','')))<5) then raise exception 'Deduction reason required'; end if;
    if (item->>'profile'='individual') <> (nullif(p_payload->>'participant_id','') is not null) then raise exception 'Wrong evaluation subject'; end if;
    if not exists(select 1 from public.teams t where t.id=(p_payload->>'team_id')::uuid and t.edition_slug=p_edition) then raise exception 'Team not in event'; end if;
    if nullif(p_payload->>'participant_id','') is not null and not exists(select 1 from public.participants p where p.id=(p_payload->>'participant_id')::uuid and p.team_id=(p_payload->>'team_id')::uuid) then raise exception 'Participant not in team'; end if;
    if nullif(p_payload->>'replaces','') is not null then
      select * into strict old from public.conduct_marks where id=(p_payload->>'replaces')::uuid for update;
      if old.voided_at is not null or old.edition_slug<>p_edition or old.team_id<>(p_payload->>'team_id')::uuid or old.participant_id is distinct from (p_payload->>'participant_id')::uuid or old.item_id<>p_payload->>'item_id' or old.round_id<>p_payload->>'round_id' then raise exception 'Correction must replace the same subject and item'; end if;
      if length(trim(coalesce(p_payload->>'correction_reason','')))<5 then raise exception 'Correction reason required'; end if;
      update public.conduct_marks set voided_at=now(),voided_by=p_actor,void_reason=p_payload->>'correction_reason' where id=old.id;
    end if;
    insert into public.conduct_marks(id,edition_slug,team_id,participant_id,item_id,round_id,points,reason_code,note,actor,source,automatic_key,replaces,correction_reason)
    values(v_id,p_edition,(p_payload->>'team_id')::uuid,(p_payload->>'participant_id')::uuid,p_payload->>'item_id',p_payload->>'round_id',(p_payload->>'points')::numeric,nullif(p_payload->>'reason_code',''),coalesce(p_payload->>'note',''),p_actor,coalesce(p_payload->>'source','manual'),p_payload->>'automatic_key',(p_payload->>'replaces')::uuid,p_payload->>'correction_reason') returning * into m;
  else raise exception 'Unknown conduct action'; end if;
  insert into public.conduct_audit(edition_slug,actor,action,details) values(p_edition,p_actor,p_action,p_payload);
  return case when p_action='mark' then to_jsonb(m) else jsonb_build_object('saved',true) end;
end $$;
revoke all on function public.write_conduct(text,text,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.write_conduct(text,text,text,jsonb,integer) to service_role;
