-- =============================================================================
-- Migration 020: Preserve user-chosen language_pref during account creation
-- Backward-compatible update to public.handle_new_auth_user()
-- =============================================================================
-- Previously handle_new_auth_user() always inserted language_pref = 'bn',
-- which could flip English signups back to Bengali before client upsert
-- completed. Now it honors raw_user_meta_data->>'language_pref' when valid
-- ('en' or 'bn') and defaults to 'bn' otherwise.
-- =============================================================================

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lang public.language_code;
begin
  v_lang := case
    when lower(coalesce(new.raw_user_meta_data->>'language_pref', '')) = 'en' then 'en'::public.language_code
    else 'bn'::public.language_code
  end;

  insert into public.users (id, email, role, language_pref, is_banned)
  values (
    new.id,
    coalesce(new.email, ''),
    'worker',
    v_lang,
    false
  )
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;
