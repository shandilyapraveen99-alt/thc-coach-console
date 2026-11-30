-- Removes the synthetic test accounts and records created during the build (run once, as project owner).
set session_replication_role = replica;
delete from public.clients where full_name = 'Test Bride (synthetic)';
update public.recipes set status = 'draft', approved_by = null, approved_at = null
  where approved_by in (select id from public.profiles where email like 'test-%@example.invalid');
delete from auth.users where email like 'test-%@example.invalid';
set session_replication_role = origin;
