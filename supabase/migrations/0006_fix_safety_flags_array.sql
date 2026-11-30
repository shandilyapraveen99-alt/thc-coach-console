-- Fix: text[] || text literal is ambiguous; use array_append.
create or replace function public.safety_screen_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f text[] := '{}';
begin
  if not new.confirmed_adult then
    raise exception 'Programme is for adults (18+) only';
  end if;
  if new.pregnant_or_breastfeeding <> 'no' then f := array_append(f, 'pregnancy_or_breastfeeding'); end if;
  if new.condition_under_treatment then f := array_append(f, 'condition_under_treatment'); end if;
  if new.takes_prescribed_medication then f := array_append(f, 'prescribed_medication'); end if;
  if new.current_injury_or_pain then f := array_append(f, 'injury_or_pain'); end if;
  if new.eating_disorder_history <> 'no' then f := array_append(f, 'eating_disorder_history'); end if;
  if new.recent_surgery_or_hospitalisation then f := array_append(f, 'recent_surgery_or_hospitalisation'); end if;

  if tg_op = 'UPDATE' and old.flags is distinct from f then
    -- answers changed: earlier clearance no longer applies
    new.clearance := 'not_required'; new.cleared_by := null; new.cleared_at := null; new.clearance_evidence := null;
  end if;
  new.flags := f;

  if cardinality(f) = 0 then
    new.clearance := 'not_required'; new.cleared_by := null; new.cleared_at := null;
  elsif new.clearance = 'cleared' then
    if new.clearance_evidence is null or length(trim(new.clearance_evidence)) < 10 then
      raise exception 'Clearance needs written evidence from a registered medical practitioner (describe the document)';
    end if;
    if not (public.is_coach_of(new.client_id) or public.is_admin()) then raise exception 'Only the coach or admin can record clearance'; end if;
    if tg_op = 'INSERT' or old.clearance <> 'cleared' then
      new.cleared_by := auth.uid(); new.cleared_at := now();
    end if;
  else
    new.clearance := 'required';
  end if;
  new.screened_at := case when tg_op = 'INSERT' or new.flags is distinct from old.flags then now() else old.screened_at end;
  return new;
end $$;
