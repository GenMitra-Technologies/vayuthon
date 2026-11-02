-- REVIEW DRAFT ONLY: generated locally; not applied by this task.
-- Preserve private-table/RLS posture while making expected rounds and incident
-- identities enforceable inside the existing serialized service RPC.
-- The migration runner records this as one transaction, but these guards also
-- make an interrupted/local replay safe to retry.  No historical migration is
-- changed and the index is rebuilt with the intended active-incident identity.
alter table public.conduct_marks add column if not exists incident_key text;
drop index if exists public.conduct_active_item;
create unique index conduct_active_item on public.conduct_marks(
  edition_slug,team_id,coalesce(participant_id,'00000000-0000-0000-0000-000000000000'::uuid),item_id,round_id,coalesce(incident_key,'')
) where voided_at is null;

create or replace function public.write_conduct(p_edition text,p_actor text,p_action text,p_payload jsonb,p_revision integer)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare s public.conduct_settings; m public.conduct_marks; old public.conduct_marks; item jsonb; entry jsonb; v_id uuid;
begin
  insert into public.conduct_settings(edition_slug) values(p_edition) on conflict do nothing;
  select * into strict s from public.conduct_settings where edition_slug=p_edition for update;
  if p_action='mark' then
    v_id := (p_payload->>'id')::uuid;
    select * into m from public.conduct_marks where id=v_id;
    if found then
      if m.edition_slug<>p_edition or m.actor<>p_actor or m.team_id<>(p_payload->>'team_id')::uuid or m.item_id<>p_payload->>'item_id' or m.round_id<>p_payload->>'round_id' or m.points<>(p_payload->>'points')::numeric or m.participant_id is distinct from (p_payload->>'participant_id')::uuid or m.reason_code is distinct from nullif(p_payload->>'reason_code','') or m.note<>coalesce(p_payload->>'note','') or m.source<>coalesce(p_payload->>'source','manual') or m.incident_key is distinct from nullif(p_payload->>'incident_key','') or m.replaces is distinct from (p_payload->>'replaces')::uuid then raise exception 'Submission identifier conflict'; end if;
      return to_jsonb(m);
    end if;
  end if;
  if p_action='mark' and nullif(p_payload->>'automatic_key','') is not null then
    select * into m from public.conduct_marks where edition_slug=p_edition and automatic_key=p_payload->>'automatic_key';
    if found then return to_jsonb(m); end if;
  end if;
  if s.revision<>p_revision then raise exception 'Rubric changed; reload before saving'; end if;
  if p_action='configure' then
    if s.locked then raise exception 'Rubric is locked'; end if;
    update public.conduct_settings set config=p_payload, revision=revision+1,updated_by=p_actor,updated_at=now() where edition_slug=p_edition;
    delete from public.conduct_rubric_items where edition_slug=p_edition and id not in (select x->>'id' from jsonb_array_elements(p_payload->'items') x);
    delete from public.conduct_reason_codes where edition_slug=p_edition and id not in (select x->>'id' from jsonb_array_elements(p_payload->'reasons') x);
    for entry in select value from jsonb_array_elements(p_payload->'items') loop insert into public.conduct_rubric_items values(p_edition,entry->>'id',entry) on conflict (edition_slug,id) do update set definition=excluded.definition; end loop;
    for entry in select value from jsonb_array_elements(p_payload->'reasons') loop insert into public.conduct_reason_codes values(p_edition,entry->>'id',entry) on conflict (edition_slug,id) do update set definition=excluded.definition; end loop;
  elsif p_action='lock' then
    if s.config='{}'::jsonb then raise exception 'Configure rubric first'; end if;
    update public.conduct_settings set locked=true,revision=revision+1,updated_by=p_actor,updated_at=now() where edition_slug=p_edition;
  elsif p_action='mark' then
    if not s.locked then raise exception 'Lock rubric before recording marks'; end if;
    select definition into strict item from public.conduct_rubric_items where edition_slug=p_edition and id=p_payload->>'item_id';
    if (p_payload->>'points')::numeric<0 or (p_payload->>'points')::numeric>(item->>'max')::numeric then raise exception 'Points outside rubric'; end if;
    if not exists(select 1 from jsonb_array_elements_text(coalesce(item->'rounds_expected',jsonb_build_array(s.config->'rounds'->0->>'id'))) r where r.value=p_payload->>'round_id') then raise exception 'Round is not expected for this criterion'; end if;
    if coalesce((item->>'incident_deduction')::integer,0)=2 then
      if nullif(p_payload->>'incident_key','') is null or (p_payload->>'points')::numeric<>2 then raise exception 'Each behaviour incident requires a unique reference and a two-point deduction'; end if;
    elsif nullif(p_payload->>'incident_key','') is not null then raise exception 'Incident references are only allowed for simple behaviour deductions'; end if;
    if item->>'mode'='deduct' and (nullif(p_payload->>'reason_code','') is null or length(trim(coalesce(p_payload->>'note','')))<5) then raise exception 'Deduction reason required'; end if;
    if (item->>'profile'='individual') <> (nullif(p_payload->>'participant_id','') is not null) then raise exception 'Wrong evaluation subject'; end if;
    if not exists(select 1 from public.teams t where t.id=(p_payload->>'team_id')::uuid and t.edition_slug=p_edition) then raise exception 'Team not in event'; end if;
    if nullif(p_payload->>'participant_id','') is not null and not exists(select 1 from public.participants p where p.id=(p_payload->>'participant_id')::uuid and p.team_id=(p_payload->>'team_id')::uuid) then raise exception 'Participant not in team'; end if;
    if nullif(p_payload->>'replaces','') is not null then
      select * into strict old from public.conduct_marks where id=(p_payload->>'replaces')::uuid for update;
      if old.voided_at is not null or old.edition_slug<>p_edition or old.team_id<>(p_payload->>'team_id')::uuid or old.participant_id is distinct from (p_payload->>'participant_id')::uuid or old.item_id<>p_payload->>'item_id' or old.round_id<>p_payload->>'round_id' or old.incident_key is distinct from nullif(p_payload->>'incident_key','') then raise exception 'Correction must replace the same subject, item, round and incident'; end if;
      if length(trim(coalesce(p_payload->>'correction_reason','')))<5 then raise exception 'Correction reason required'; end if;
      update public.conduct_marks set voided_at=now(),voided_by=p_actor,void_reason=p_payload->>'correction_reason' where id=old.id;
    end if;
    insert into public.conduct_marks(id,edition_slug,team_id,participant_id,item_id,round_id,points,reason_code,note,actor,source,automatic_key,incident_key,replaces,correction_reason)
    values(v_id,p_edition,(p_payload->>'team_id')::uuid,(p_payload->>'participant_id')::uuid,p_payload->>'item_id',p_payload->>'round_id',(p_payload->>'points')::numeric,nullif(p_payload->>'reason_code',''),coalesce(p_payload->>'note',''),p_actor,coalesce(p_payload->>'source','manual'),p_payload->>'automatic_key',nullif(p_payload->>'incident_key',''),(p_payload->>'replaces')::uuid,p_payload->>'correction_reason') returning * into m;
  else raise exception 'Unknown conduct action'; end if;
  insert into public.conduct_audit(edition_slug,actor,action,details) values(p_edition,p_actor,p_action,p_payload);
  return case when p_action='mark' then to_jsonb(m) else jsonb_build_object('saved',true) end;
end $$;
revoke all on function public.write_conduct(text,text,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.write_conduct(text,text,text,jsonb,integer) to service_role;
