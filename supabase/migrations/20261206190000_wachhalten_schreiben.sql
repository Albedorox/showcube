-- Wachhalten mit echtem Schreibzugriff. Anleitung: docs/backend.md, Abschnitt zum Free-Plan.
--
-- Am 6.12.2026 war das Projekt pausiert, obwohl der Workflow „Supabase wachhalten“ alle zwei Tage grün gelesen hat.
-- Supabase pausiert Free-Projekte mit zu wenig Zugriffen über 7 Tage („ein paar Anfragen pro Tag“ reichen laut Supabase).
-- Jetzt läuft der Workflow zweimal am Tag (scripts/supabase-wachhalten.mjs). Jedes Mal schreibt er dreimal einen
-- Zufallswert in die eine Zeile von keepalive und liest ihn wieder aus.
--
-- Schreiben geht nur über diese Funktion, auch ohne Anmeldung (der Workflow hat nur den öffentlichen Schlüssel).
-- Sie ändert nur die eine Zeile und nimmt nur 32 Zeichen 0-9 und a-f an. Mehr kann damit niemand anstellen.

alter table public.keepalive
  add column if not exists wert text,
  add column if not exists zuletzt timestamptz;

create or replace function public.wachhalten(p_wert text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  w text;
begin
  if p_wert is null or p_wert !~ '^[0-9a-f]{32}$' then
    raise exception 'Der Wert muss aus genau 32 Zeichen 0-9 und a-f bestehen' using errcode = '22023';
  end if;
  update public.keepalive set wert = p_wert, zuletzt = now() where id = 1 returning wert into w;
  return w;
end $$;
revoke execute on function public.wachhalten(text) from public, authenticated;
grant execute on function public.wachhalten(text) to anon;
