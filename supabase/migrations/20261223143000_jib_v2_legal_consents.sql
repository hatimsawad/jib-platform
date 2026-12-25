-- Consent versioning for JIB v2.0.
-- REVIEW ONLY. Do not apply to production without the owner's explicit approval.
begin;

alter table public.profiles
  add column if not exists legal_consent_at timestamptz,
  add column if not exists legal_consent_version text,
  add column if not exists terms_version text,
  add column if not exists privacy_version text,
  add column if not exists returns_version text;

create index if not exists profiles_legal_consent_version_idx
  on public.profiles(legal_consent_version, legal_consent_at);

comment on column public.profiles.legal_consent_at is
  $consent$Timestamp of the user's explicit acceptance of the displayed legal documents.$consent$;
comment on column public.profiles.legal_consent_version is
  'Immutable version identifier shown next to the legal consent checkbox.';

commit;
