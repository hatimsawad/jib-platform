-- Reconcile the legal consent migration applied to jib-test with the repository.
-- The database already records version 20261225124558; this file preserves the exact
-- reviewed SQL under the applied migration version. It is not to be re-applied.
alter table public.profiles
  add column if not exists legal_consent_at timestamptz,
  add column if not exists legal_consent_version text,
  add column if not exists terms_version text,
  add column if not exists privacy_version text,
  add column if not exists returns_version text;

create index if not exists profiles_legal_consent_version_idx
  on public.profiles(legal_consent_version, legal_consent_at);

comment on column public.profiles.legal_consent_at is
  $$Timestamp of the user's explicit acceptance of the displayed legal documents.$$;
comment on column public.profiles.legal_consent_version is
  'Immutable version identifier shown next to the legal consent checkbox.';
