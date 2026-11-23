-- Keep the privileged role lookup outside the exposed API schema.
create function private.is_catalog_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.catalog_admins where user_id = (select auth.uid())); $$;
revoke all on function private.is_catalog_admin() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_catalog_admin() to authenticated;

create or replace function public.is_catalog_admin()
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.is_catalog_admin(); $$;

-- Separate writes from SELECT so reads evaluate a single access policy.
drop policy courses_admin_write on public.courses;
create policy courses_admin_insert on public.courses for insert to authenticated
with check ((select public.is_catalog_admin()));
create policy courses_admin_update on public.courses for update to authenticated
using ((select public.is_catalog_admin())) with check ((select public.is_catalog_admin()));
create policy courses_admin_delete on public.courses for delete to authenticated
using ((select public.is_catalog_admin()));

drop policy topics_admin_write on public.topics;
create policy topics_admin_insert on public.topics for insert to authenticated
with check ((select public.is_catalog_admin()));
create policy topics_admin_update on public.topics for update to authenticated
using ((select public.is_catalog_admin())) with check ((select public.is_catalog_admin()));
create policy topics_admin_delete on public.topics for delete to authenticated
using ((select public.is_catalog_admin()));

drop policy documents_admin_write on public.documents;
create policy documents_admin_insert on public.documents for insert to authenticated
with check ((select public.is_catalog_admin()));
create policy documents_admin_update on public.documents for update to authenticated
using ((select public.is_catalog_admin())) with check ((select public.is_catalog_admin()));
create policy documents_admin_delete on public.documents for delete to authenticated
using ((select public.is_catalog_admin()));
