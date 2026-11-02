-- Permit anonymisation while retaining correction chronology and numeric evidence.
alter table public.conduct_marks alter column team_id drop not null;
create function public.guard_conduct_history() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='DELETE' then raise exception 'Conduct history cannot be deleted'; end if;
  if current_setting('conduct.retention_redaction',true)='on' then return new; end if;
  if tg_table_name='conduct_audit' then raise exception 'Conduct audit is append-only'; end if;
  if old.voided_at is not null or new.voided_at is null or new.voided_by is null or length(trim(coalesce(new.void_reason,'')))<5 or
    (to_jsonb(old)-array['voided_at','voided_by','void_reason']) is distinct from (to_jsonb(new)-array['voided_at','voided_by','void_reason']) then
    raise exception 'Marks are immutable; use a void-and-replace correction';
  end if;
  return new;
end $$;
revoke all on function public.guard_conduct_history() from public,anon,authenticated;
create trigger conduct_marks_immutable before update or delete on public.conduct_marks for each row execute function public.guard_conduct_history();
create trigger conduct_audit_immutable before update or delete on public.conduct_audit for each row execute function public.guard_conduct_history();
