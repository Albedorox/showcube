-- Sicherheit, zweite Runde (Sicherheitscheck vom 29.11.2026). Anleitung: docs/sicherheit.md
--
-- 1. Koppeln: Falsche Codes werden jetzt wirklich gezählt. Bisher hat die Funktion bei einem falschen Code einen Fehler
--    geworfen. Ein Fehler rollt die ganze Anfrage zurück, auch den Eintrag in koppel_versuche. Die Sperren (10 pro Konto
--    und Stunde, 100 über alle Konten in 10 Minuten) haben darum nie gegriffen. Jetzt setzt die Funktion bei einem falschen
--    Code nur den Status 400 und gibt dieselbe Fehlermeldung zurück. Die Anfrage läuft dabei ohne Fehler durch, der
--    Fehlversuch bleibt gespeichert, und für das Panel sieht die Antwort aus wie bisher.
--    Außerdem trifft die Sperre über alle Konten nur noch Konten, die selbst gerade einen falschen Code geschickt haben.
--    Sonst könnte jemand mit ein paar Konten absichtlich falsche Codes schicken und das Koppeln für alle Kunden blockieren.
-- 2. Bericht-Links bekommen ein Siegel (HMAC-SHA256). Der geheime Schlüssel entsteht in dieser Migration und liegt nur in
--    der Datenbank (Schema intern, für niemanden über die API lesbar). Den Bericht baut der Server selbst zusammen:
--    Name des Betriebs aus dem Konto, Zeitpunkt vom Server und, wenn die Boxen zählen, die Einblendungen aus deren Meldungen.
--    Der Bericht (release/bericht.html) fragt beim Öffnen bericht_pruefen, ob das Siegel stimmt.

-- ---------- 1. Koppeln ----------
create or replace function public.bildschirm_koppeln(p_code text, p_name text, p_standort text, p_ausrichtung text, p_show_id text, p_betrieb uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  b uuid := coalesce(p_betrieb, public.mein_betrieb());
  r public.bildschirme;
begin
  if b is null or not public.ist_mitglied(b) then raise exception 'Kein Betrieb zu diesem Konto' using errcode = '42501'; end if;
  delete from public.koppel_versuche where zeit < now() - interval '1 day';
  if (select count(*) from public.koppel_versuche where user_id = me and zeit > now() - interval '1 hour') >= 10 then
    raise exception 'Zu viele falsche Codes. Bitte in einer Stunde nochmal versuchen.' using errcode = 'P0001';
  end if;
  -- Mehr als 100 Fehlversuche in 10 Minuten über alle Konten gibt es im echten Betrieb nicht, das ist jemand am Durchprobieren.
  -- Dann wartet, wer selbst in diesen 10 Minuten falsch geraten hat. Wer sauber ist, koppelt weiter.
  if (select count(*) from public.koppel_versuche where zeit > now() - interval '10 minutes') >= 100
     and exists (select 1 from public.koppel_versuche where user_id = me and zeit > now() - interval '10 minutes') then
    raise exception 'Gerade probiert jemand sehr viele falsche Codes. Weil auch dein letzter Code nicht stimmte, versuch es bitte in zehn Minuten nochmal.' using errcode = 'P0001';
  end if;
  select * into r from public.bildschirme
    where code = regexp_replace(coalesce(p_code, ''), '\D', '', 'g') and betrieb_id is null and code_bis > now()
    for update;
  if not found then
    -- Kein raise: Ein Fehler würde diesen Eintrag mit zurückrollen, dann zählte keine Sperre.
    -- Stattdessen Status 400 mit derselben Meldung, die bisher der raise lieferte. Die API speichert die Anfrage
    -- trotzdem (nur ein raise rollt zurück), und jedes Panel, auch ein älteres, zeigt die Meldung wie gewohnt.
    insert into public.koppel_versuche (user_id) values (me);
    perform set_config('response.status', '400', true);
    return jsonb_build_object('code', 'P0001', 'message', 'Diesen Code kennen wir nicht. Steht er noch auf dem Fernseher?', 'details', null, 'hint', null);
  end if;
  update public.bildschirme set betrieb_id = b, code = null, code_bis = null, gekoppelt = now(),
      name = coalesce(nullif(trim(p_name), ''), 'Bildschirm'), standort = coalesce(trim(p_standort), ''),
      ausrichtung = case when p_ausrichtung = 'port' then 'port' else 'land' end, show_id = p_show_id,
      protokoll = public.protokoll_plus('[]', 'Gekoppelt')
    where id = r.id returning * into r;
  return to_jsonb(r) - 'geraet' - 'foto';
end $$;
revoke execute on function public.bildschirm_koppeln(text, text, text, text, text, uuid) from public, anon;
grant execute on function public.bildschirm_koppeln(text, text, text, text, text, uuid) to authenticated;

-- ---------- 2. Siegel für Bericht-Links ----------
create extension if not exists pgcrypto with schema extensions;

-- Nicht über die API erreichbar: Das Schema intern ist nicht freigegeben (supabase/config.toml, [api] schemas),
-- und anon/authenticated haben darauf keine Rechte. Nur die Funktionen unten (security definer) lesen den Schlüssel.
create schema if not exists intern;
revoke all on schema intern from public, anon, authenticated;
create table if not exists intern.schluessel (name text primary key, wert bytea not null, erstellt timestamptz not null default now());
alter table intern.schluessel enable row level security;
revoke all on intern.schluessel from public, anon, authenticated;
-- Zufälliger Schlüssel, nur hier in der Datenbank. Neu würfeln macht alle alten Bericht-Links ungültig:
--   update intern.schluessel set wert = extensions.gen_random_bytes(32), erstellt = now() where name = 'bericht';
insert into intern.schluessel (name, wert) values ('bericht', extensions.gen_random_bytes(32)) on conflict (name) do nothing;

-- Base64 für Adressen (wie btoa im Browser, mit - und _ statt + und /, ohne = am Ende).
create or replace function intern.b64url(b bytea) returns text
language sql immutable set search_path = '' as $$
  select rtrim(translate(encode(b, 'base64'), E'+/\n', '-_'), '=');
$$;
create or replace function intern.siegel(daten text) returns text
language sql stable set search_path = '' as $$
  select intern.b64url(extensions.hmac(convert_to(daten, 'UTF8'), (select s.wert from intern.schluessel s where s.name = 'bericht'), 'sha256'));
$$;
revoke all on function intern.b64url(bytea), intern.siegel(text) from public, anon, authenticated;

-- Panel: Bericht für einen Werbepartner bauen und siegeln. Zurück kommt der Teil des Links hinter #: <daten>.<siegel>.
-- p_bericht ist der Bericht, wie das Panel ihn sieht (shared/werbung.ts, Typ Bericht). Der Server ersetzt darin
-- - betrieb durch den Namen aus dem Konto (sofern dort einer steht), stand durch die Serverzeit,
-- - echt, tage und bildschirme: Melden alle Boxen des Berichts ihre Zählung (bildschirme.zustand.werbung, die letzten 62 Tage),
--   zählt der Server selbst. Sonst bleiben es die hochgerechneten Werte aus dem Panel, mit echt = false.
create or replace function public.bericht_signieren(p_betrieb uuid, p_partner text, p_bildschirme uuid[], p_bericht jsonb)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  b jsonb := p_bericht;
  ids uuid[];
  name text;
  gezaehlt boolean;
  tage jsonb;
  zeilen jsonb;
  daten text;
begin
  if p_betrieb is null or not public.ist_mitglied(p_betrieb) then raise exception 'Kein Zugriff auf diesen Betrieb' using errcode = '42501'; end if;
  if jsonb_typeof(b) is distinct from 'object' or b ->> 'v' is distinct from '1' then raise exception 'Bericht ungültig' using errcode = '22023'; end if;
  if octet_length(b::text) > 300000 then raise exception 'Bericht zu groß' using errcode = '22023'; end if;
  if coalesce(p_partner, '') = '' or length(p_partner) > 100 then raise exception 'Partner fehlt' using errcode = '22023'; end if;

  -- Nur Bildschirme dieses Betriebs zählen.
  select coalesce(array_agg(s.id), '{}') into ids from public.bildschirme s where s.betrieb_id = p_betrieb and s.id = any (coalesce(p_bildschirme, '{}'));
  select nullif(trim(x.name), '') into name from public.betriebe x where x.id = p_betrieb;

  select count(*) > 0 and coalesce(bool_and(jsonb_typeof(s.zustand -> 'werbung') = 'object'), false) into gezaehlt
    from public.bildschirme s where s.id = any (ids);

  if gezaehlt then
    -- Einblendungen dieses Partners pro Tag über alle Boxen. Zahlen von der Box werden auf 0 bis 1 Milliarde begrenzt.
    with e as (
      select s.id, w.key as tag,
        case when jsonb_typeof(w.value -> p_partner) = 'number' then greatest(0, least(round((w.value ->> p_partner)::numeric), 1e9)) else 0 end as n
      from public.bildschirme s, jsonb_each(s.zustand -> 'werbung') w
      where s.id = any (ids) and w.key ~ '^\d{4}-\d{2}-\d{2}$' and jsonb_typeof(w.value) = 'object')
    select coalesce((select jsonb_agg(jsonb_build_array(t.tag, t.n) order by t.tag) from (select tag, sum(n)::bigint as n from e group by tag) t where t.n > 0), '[]'::jsonb),
      coalesce((select jsonb_agg(jsonb_build_array(s.name, coalesce(s.standort, ''), coalesce((select sum(e.n)::bigint from e where e.id = s.id), 0)) order by s.name)
        from public.bildschirme s where s.id = any (ids)), '[]'::jsonb)
      into tage, zeilen;
    b := b || jsonb_build_object('tage', tage, 'bildschirme', zeilen);
  end if;

  b := b || jsonb_build_object(
    'betrieb', coalesce(name, left(coalesce(b ->> 'betrieb', ''), 200)),
    'stand', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'echt', gezaehlt);
  daten := intern.b64url(convert_to(b::text, 'UTF8'));
  return daten || '.' || intern.siegel(daten);
end $$;
revoke execute on function public.bericht_signieren(uuid, text, uuid[], jsonb) from public, anon;
grant execute on function public.bericht_signieren(uuid, text, uuid[], jsonb) to authenticated;

-- Bericht: Stimmt das Siegel? Für jeden lesbar, auch ohne Anmeldung (der Partner hat kein Konto).
-- Verrät nichts über den Schlüssel: Verglichen werden die Prüfsummen beider Siegel, nicht die Siegel selbst.
create or replace function public.bericht_pruefen(p_link text)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  teile text[];
begin
  if p_link is null or length(p_link) > 600000 then return false; end if;
  teile := string_to_array(p_link, '.');
  if coalesce(array_length(teile, 1), 0) <> 2 or teile[1] = '' or teile[2] = '' then return false; end if;
  return extensions.digest(intern.siegel(teile[1]), 'sha256') = extensions.digest(teile[2], 'sha256');
end $$;
revoke execute on function public.bericht_pruefen(text) from public;
grant execute on function public.bericht_pruefen(text) to anon, authenticated;
