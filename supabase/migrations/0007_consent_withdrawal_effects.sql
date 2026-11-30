-- Withdrawal has consequences (DPDP Act s.6(4)–(6)): stop processing and erase unless retention is required by law.
create or replace function public.consent_withdrawal_effects() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.withdrawn_at is null and new.withdrawn_at is not null then
    if new.purpose = 'health_disclosure' and not public.has_consent(new.client_id, 'health_disclosure') then
      delete from public.client_health_disclosures where client_id = new.client_id;
    elsif new.purpose = 'coaching_core' and not public.has_consent(new.client_id, 'coaching_core') then
      update public.enrolments set status = 'withdrawn' where client_id = new.client_id and status in ('trial', 'active', 'paused');
      update public.plans set status = 'archived' where client_id = new.client_id and status in ('approved', 'published');
      insert into public.data_requests (client_id, kind, details, status)
      values (new.client_id, 'withdraw_consent', 'Coaching consent withdrawn on ' || to_char(new.withdrawn_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') || ' IST. Erase personal data except records the law requires us to keep.', 'open');
    end if;
  end if;
  return null;
end $$;
create trigger t_consent_effects after update of withdrawn_at on public.consents
  for each row execute function public.consent_withdrawal_effects();
