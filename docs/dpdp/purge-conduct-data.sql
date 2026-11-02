-- OWNER-RUN ONLY after retention approval; never executed against a live database by this task.
-- Run before purge-minor-data.sql. All ages score equally; this only enforces privacy retention.
-- Extend this predicate to approved adult retention dates before production release.
-- DRY RUN: counts include whole-team observations that could identify an expired minor.
select count(*) as affected_marks from public.conduct_marks m
where exists(select 1 from public.participants p where p.team_id=m.team_id
  and (p.age_category='minor' or p.under13_flagged_at is not null)
  and p.minor_data_delete_after<current_date);

begin;
set local conduct.retention_redaction='on';
create temporary table conduct_retention_marks on commit drop as
select m.id from public.conduct_marks m where exists(
 select 1 from public.participants p where p.team_id=m.team_id
 and (p.age_category='minor' or p.under13_flagged_at is not null)
 and p.minor_data_delete_after<current_date);
-- Audit payloads include original identifiers, observations and correction reasons.
update public.conduct_audit a set details=jsonb_build_object('redacted',true),actor='retention-redacted'
where a.action='mark' and (a.details->>'id')::uuid in(select id from conduct_retention_marks);
update public.conduct_marks set team_id=null,participant_id=null,note='',reason_code=null,
 actor='retention-redacted',voided_by=case when voided_by is null then null else 'retention-redacted' end,
 void_reason=case when void_reason is null then null else 'retention-redacted' end,
 correction_reason=null,automatic_key=null
where id in(select id from conduct_retention_marks);
commit;
-- Verify that affected_marks is zero by repeating the DRY RUN.
