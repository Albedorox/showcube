-- Ausfall-Meldung: ShowCube meldet sich, wenn ein Bildschirm ausfällt, und wenn er wieder da ist.
--
-- So läuft es:
-- 1. pg_cron ruft jede Minute ausfall_pruefen() auf. Die Funktion vergleicht den letzten Herzschlag jeder Box
--    (bildschirme.zuletzt) mit der Einstellung des Betriebs (einstellungen.alert: an/aus, nach wie vielen Minuten, wohin).
-- 2. Neue Ausfälle kommen in `ausfaelle`. Alle Ausfälle eines Betriebs aus einem Durchlauf ergeben EINE Meldung
--    in `meldungen` (fällt das WLAN im Laden aus, kommt eine Mail und nicht fünf).
-- 3. Für offene Meldungen ruft die Datenbank (pg_net) die Edge Function `ausfall-meldung` auf. Sie holt sich die
--    Meldungen mit meldungen_holen(), schickt E-Mail und Push und trägt das Ergebnis mit meldung_ergebnis() ein.
--    Klappt der Versand nicht, probiert es ein späterer Durchlauf noch einmal, höchstens sechsmal.
--
-- Keine Fehlalarme:
-- - Schläft der Bildschirm laut Zeitplan (nachts schwarz, Ruhetag), wird nichts gemeldet. Viele Läden schalten nachts die
--    Steckdosen aus. Ist die Box nach dem Aufwachen noch weg, kommt die Meldung nach der eingestellten Zeit.
-- - Stand die Prüfung selbst still (Server pausiert oder gewartet), fängt die Wartezeit für alle Boxen neu an.
--
-- Adresse der Edge Function und die Push-Schlüssel trägt scripts/ausfall-einrichten.mjs beim Ausrollen ein.
-- Solange die Adresse fehlt (lokal, Tests), wird nichts verschickt.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- ---------- Tabellen ----------
-- Eine Zeile mit dem Stand der Prüfung und den Zugangsdaten für den Versand. Für niemanden über die API lesbar.
create table public.ausfall_wache (
  id int primary key default 1 check (id = 1),
  lauf timestamptz,                         -- letzter Durchlauf
  wach_seit timestamptz,                    -- seit wann die Prüfung ohne Lücke läuft
  adresse text,                             -- Edge Function, leer = es wird nichts verschickt
  schluessel text not null default encode(extensions.gen_random_bytes(32), 'hex'),  -- damit weist sich die Datenbank bei der Function aus
  vapid_oeffentlich text, vapid_privat text -- Schlüsselpaar für Web-Push
);
insert into public.ausfall_wache (id) values (1);

-- Was verschickt wird oder wurde.
create table public.meldungen (
  id bigint generated always as identity primary key,
  betrieb_id uuid not null references public.betriebe on delete cascade,
  user_id uuid references auth.users on delete cascade,   -- nur bei Test-Meldungen: geht nur an dieses Konto
  art text not null check (art in ('ausfall', 'wieder_da', 'test')),
  erstellt timestamptz not null default now(),
  versuche int not null default 0,
  naechster timestamptz not null default now(),
  fertig timestamptz,
  mail_ok boolean not null default false,
  push_ok boolean not null default false,
  fehler text
);
create index on public.meldungen (naechster) where fertig is null;
create index on public.meldungen (betrieb_id);
create index on public.meldungen (user_id);

create table public.ausfaelle (
  id bigint generated always as identity primary key,
  betrieb_id uuid not null references public.betriebe on delete cascade,
  bildschirm_id uuid not null references public.bildschirme on delete cascade,
  seit timestamptz not null,                -- letzter Herzschlag vor dem Ausfall
  erkannt timestamptz not null default now(),
  gemeldet timestamptz,                     -- wann E-Mail oder Push wirklich raus waren
  weg text,                                 -- 'E-Mail', 'Push' oder 'E-Mail und Push'
  zurueck timestamptz,
  meldung bigint references public.meldungen on delete set null,
  meldung_zurueck bigint references public.meldungen on delete set null
);
create unique index ausfaelle_offen on public.ausfaelle (bildschirm_id) where zurueck is null;
create index on public.ausfaelle (betrieb_id);
create index on public.ausfaelle (meldung);
create index on public.ausfaelle (meldung_zurueck);

-- Geräte, die Push eingeschaltet haben. Gehört zum Konto, nicht zum Betrieb.
create table public.push_geraete (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  erstellt timestamptz not null default now()
);
create index on public.push_geraete (user_id);

alter table public.ausfall_wache enable row level security;
alter table public.meldungen enable row level security;
alter table public.ausfaelle enable row level security;
alter table public.push_geraete enable row level security;
revoke all on public.ausfall_wache, public.meldungen, public.ausfaelle, public.push_geraete from anon, authenticated;
create policy "Ausfälle des Betriebs" on public.ausfaelle for select to authenticated using (public.ist_mitglied(betrieb_id));
grant select on public.ausfaelle to authenticated;

-- ---------- Zeitplan ----------
-- Ist der Bildschirm zu diesem Zeitpunkt laut Zeitplan aus? Gleiche Regel wie periodOf() im Panel und im Player.
-- Den Zeitplan schreibt das Panel des Kunden. Steht dort Unsinn, gilt „läuft“, und die Prüfung geht für alle weiter.
create function public.ruht(cfg jsonb, t timestamptz) returns boolean
language plpgsql stable set search_path = '' as $$
declare o timestamp := t at time zone 'Europe/Berlin'; z time := o::time; von time; bis time;
begin
  if cfg is null then return false; end if;
  if jsonb_typeof(cfg -> 'offDays') = 'array' and (cfg -> 'offDays') @> to_jsonb(extract(dow from o)::int) then return true; end if;
  if coalesce(cfg ->> 'offOn', 'false') <> 'true' then return false; end if;
  von := (cfg ->> 'offFrom')::time; bis := (cfg ->> 'offTo')::time;
  if von is null or bis is null then return false; end if;
  return case when von <= bis then z >= von and z < bis else z >= von or z < bis end;
exception when others then return false;
end $$;

-- ---------- Prüfung, jede Minute ----------
create function public.meldung_anstossen() returns void
language plpgsql security definer set search_path = '' as $$
declare w public.ausfall_wache;
begin
  select * into w from public.ausfall_wache where id = 1;
  if w.adresse is null then return; end if;
  perform net.http_post(url := w.adresse, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-showcube-wache', w.schluessel), timeout_milliseconds := 60000);
end $$;

create function public.ausfall_pruefen() returns void
language plpgsql security definer set search_path = '' as $$
declare
  w public.ausfall_wache;
  jetzt timestamptz := now();
  b uuid; m bigint;
begin
  select * into w from public.ausfall_wache where id = 1 for update skip locked;
  if not found then return; end if;
  if w.lauf is null or w.lauf < jetzt - interval '3 minutes' then w.wach_seit := jetzt; end if;
  update public.ausfall_wache set lauf = jetzt, wach_seit = w.wach_seit where id = 1;

  -- Wieder da: Die Box hat sich eben gemeldet. Eine Nachricht gibt es nur, wenn auch der Ausfall gemeldet wurde.
  update public.ausfaelle a set zurueck = jetzt from public.bildschirme s
    where s.id = a.bildschirm_id and a.zurueck is null and s.zuletzt > a.seit and s.zuletzt > jetzt - interval '90 seconds';
  for b in select distinct a.betrieb_id from public.ausfaelle a left join public.meldungen x on x.id = a.meldung
    where a.zurueck = jetzt and a.meldung_zurueck is null and (a.gemeldet is not null or x.versuche > 0)
  loop
    insert into public.meldungen (betrieb_id, art) values (b, 'wieder_da') returning id into m;
    update public.ausfaelle a set meldung_zurueck = m where a.betrieb_id = b and a.zurueck = jetzt
      and (a.gemeldet is not null or exists (select 1 from public.meldungen x where x.id = a.meldung and x.versuche > 0));
  end loop;

  -- Neu ausgefallen. Ist eine Box fällig, kommen die Boxen desselben Betriebs mit, die in der nächsten Minute fällig wären.
  with kandidat as (
    select s.id, s.betrieb_id, s.zuletzt, greatest(s.zuletzt, s.gekoppelt, w.wach_seit) < jetzt - e.warten as faellig
    from public.bildschirme s
      join public.betriebe bt on bt.id = s.betrieb_id
      cross join lateral (select make_interval(mins => case when bt.einstellungen -> 'alert' ->> 'after' ~ '^\d{1,3}$'
        then greatest(5, least(60, (bt.einstellungen -> 'alert' ->> 'after')::int)) else 10 end) as warten) e
    where s.zuletzt is not null and coalesce(bt.einstellungen -> 'alert' ->> 'on', 'true') <> 'false'
      and greatest(s.zuletzt, s.gekoppelt, w.wach_seit) < jetzt - e.warten + interval '1 minute'
      and not exists (select 1 from public.ausfaelle a where a.bildschirm_id = s.id and a.zurueck is null)
      and not exists (
        select 1 from (select p.paket -> 'config' as cfg from public.pakete p
            where p.betrieb_id = s.betrieb_id and p.show_id = s.show_id order by p.revision desc limit 1) c,
          generate_series(jetzt - e.warten, jetzt, interval '1 minute') t
        where public.ruht(c.cfg, t))
  )
  insert into public.ausfaelle (betrieb_id, bildschirm_id, seit)
    select k.betrieb_id, k.id, k.zuletzt from kandidat k
    where exists (select 1 from kandidat f where f.betrieb_id = k.betrieb_id and f.faellig)
    on conflict do nothing;
  for b in select distinct a.betrieb_id from public.ausfaelle a where a.erkannt = jetzt and a.zurueck is null and a.meldung is null
  loop
    insert into public.meldungen (betrieb_id, art) values (b, 'ausfall') returning id into m;
    update public.ausfaelle set meldung = m where betrieb_id = b and erkannt = jetzt and zurueck is null and meldung is null;
  end loop;

  if exists (select 1 from public.meldungen where fertig is null and naechster <= jetzt and versuche < 6) then perform public.meldung_anstossen(); end if;
end $$;

-- ---------- Für die Edge Function ----------
-- Fällige Meldungen abholen, mit Empfängern und Inhalt. Wer abholt, hat die Meldung für ein paar Minuten für sich.
create function public.meldungen_holen(p_schluessel text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  w public.ausfall_wache;
  r public.meldungen;
  wohin text; an boolean; name text; schirme jsonb; mails jsonb; geraete jsonb;
  liste jsonb := '[]';
begin
  select * into w from public.ausfall_wache where id = 1;
  if p_schluessel is null or p_schluessel <> w.schluessel then raise exception 'Schlüssel stimmt nicht' using errcode = '42501'; end if;
  for r in select * from public.meldungen where fertig is null and naechster <= now() and versuche < 6 order by id limit 50 for update skip locked
  loop
    select bt.name, coalesce(bt.einstellungen -> 'alert' ->> 'on', 'true') <> 'false', coalesce(bt.einstellungen -> 'alert' ->> 'to', '')
      into name, an, wohin from public.betriebe bt where bt.id = r.betrieb_id;
    -- Inhalt erst jetzt bestimmen: Boxen, die inzwischen wieder da sind, gehören nicht mehr in die Ausfall-Meldung.
    select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'standort', s.standort, 'seit', a.seit, 'zurueck', a.zurueck) order by s.standort, s.name), '[]')
      into schirme from public.ausfaelle a join public.bildschirme s on s.id = a.bildschirm_id
      where (r.art = 'ausfall' and a.meldung = r.id and a.zurueck is null) or (r.art = 'wieder_da' and a.meldung_zurueck = r.id);
    if r.art <> 'test' and (not an or schirme = '[]'::jsonb) then
      update public.meldungen set fertig = now(), fehler = 'entfallen' where id = r.id; continue;
    end if;
    -- Empfänger: alle Konten des Betriebs mit bestätigter E-Mail, die nicht gesperrt sind. Test nur an das eigene Konto.
    with konten as (
      select u.id, u.email from auth.users u
      where u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until < now())
        and case when r.art = 'test' then u.id = r.user_id else exists (select 1 from public.mitglieder mg where mg.betrieb_id = r.betrieb_id and mg.user_id = u.id) end)
    select coalesce((select jsonb_agg(k.email) from konten k where k.email <> ''), '[]'),
      coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'endpoint', g.endpoint, 'p256dh', g.p256dh, 'auth', g.auth)) from public.push_geraete g join konten k on k.id = g.user_id), '[]')
      into mails, geraete;
    if wohin = 'nur E-Mail' then geraete := '[]'; end if;
    update public.meldungen set versuche = r.versuche + 1, naechster = now() + make_interval(mins => (r.versuche + 1) * (r.versuche + 1) + 1) where id = r.id;
    liste := liste || jsonb_build_object('id', r.id, 'art', r.art, 'betrieb', name, 'schirme', schirme,
      -- „nur Push“ ohne eingeschaltetes Gerät käme nirgends an, dann geht doch eine E-Mail raus.
      'mail', not r.mail_ok and (wohin <> 'nur Push aufs Handy' or geraete = '[]'::jsonb), 'mail_ok', r.mail_ok, 'push_ok', r.push_ok,
      'empfaenger', mails, 'geraete', case when r.push_ok then '[]'::jsonb else geraete end);
  end loop;
  return jsonb_build_object('meldungen', liste, 'vapid', jsonb_build_object('oeffentlich', w.vapid_oeffentlich, 'privat', w.vapid_privat));
end $$;

-- Ergebnis eintragen. p_tot: Geräte, die der Push-Dienst nicht mehr kennt (App gelöscht, Erlaubnis entzogen).
create function public.meldung_ergebnis(p_schluessel text, p_id bigint, p_fertig boolean, p_mail boolean, p_push boolean, p_fehler text, p_tot uuid[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare r public.meldungen;
begin
  if not exists (select 1 from public.ausfall_wache where schluessel = p_schluessel) then raise exception 'Schlüssel stimmt nicht' using errcode = '42501'; end if;
  delete from public.push_geraete where id = any (p_tot);
  update public.meldungen set mail_ok = mail_ok or p_mail, push_ok = push_ok or p_push, fehler = left(p_fehler, 500),
    fertig = case when p_fertig then now() end where id = p_id returning * into r;
  if r.mail_ok or r.push_ok then
    update public.ausfaelle set gemeldet = coalesce(gemeldet, now()),
      weg = case when r.mail_ok and r.push_ok then 'E-Mail und Push' when r.mail_ok then 'E-Mail' else 'Push' end where meldung = p_id;
  end if;
end $$;

-- ---------- Für das Panel ----------
create function public.push_schluessel() returns text
language sql stable security definer set search_path = '' as $$ select vapid_oeffentlich from public.ausfall_wache where id = 1; $$;

-- Dieses Gerät für Push anmelden. Nur Adressen der bekannten Push-Dienste, damit der Server nichts Fremdes anruft.
create function public.push_anmelden(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if public.mein_betrieb() is null or not public.konto_ok() then raise exception 'Kein Betrieb zu diesem Konto' using errcode = '42501'; end if;
  if p_endpoint is null or length(p_endpoint) > 1000 or p_endpoint !~ '^https://(fcm\.googleapis\.com|[a-z0-9-]+\.google\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[^\s]+$'
    or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{86,88}$' or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{21,24}$' then
    raise exception 'Dieser Browser wird für Push nicht unterstützt' using errcode = '22023';
  end if;
  insert into public.push_geraete (user_id, endpoint, p256dh, auth) values (me, p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = me, p256dh = excluded.p256dh, auth = excluded.auth, erstellt = now();
  -- Höchstens zehn Geräte pro Konto, die ältesten fallen weg.
  delete from public.push_geraete where user_id = me and id not in (select id from public.push_geraete where user_id = me order by erstellt desc, id limit 10);
end $$;
create function public.push_abmelden(p_endpoint text) returns void
language sql security definer set search_path = '' as $$ delete from public.push_geraete where endpoint = p_endpoint and user_id = (select auth.uid()); $$;

-- Test-Meldung an das eigene Konto. Gibt die Nummer zurück, mit meldung_stand() fragt das Panel, ob sie raus ist.
create function public.meldung_testen() returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); b uuid := public.mein_betrieb(); m bigint;
begin
  if b is null or not public.konto_ok() then raise exception 'Kein Betrieb zu diesem Konto' using errcode = '42501'; end if;
  if not exists (select 1 from public.ausfall_wache where adresse is not null) then raise exception 'Der Versand ist auf dem Server noch nicht eingerichtet.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('meldung_testen' || me::text));
  if (select count(*) from public.meldungen where user_id = me and art = 'test' and erstellt > now() - interval '1 hour') >= 5 then
    raise exception 'Das waren schon fünf Tests in einer Stunde. Bitte später noch einmal.' using errcode = 'P0001';
  end if;
  insert into public.meldungen (betrieb_id, user_id, art) values (b, me, 'test') returning id into m;
  perform public.meldung_anstossen();
  return m;
end $$;
create function public.meldung_stand(p_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('fertig', fertig is not null, 'mail', mail_ok, 'push', push_ok, 'fehler', fehler is not null)
    from public.meldungen where id = p_id and user_id = (select auth.uid());
$$;

revoke execute on function public.ruht, public.meldung_anstossen, public.ausfall_pruefen, public.meldungen_holen, public.meldung_ergebnis,
  public.push_schluessel, public.push_anmelden, public.push_abmelden, public.meldung_testen, public.meldung_stand from public, anon, authenticated;
grant execute on function public.meldungen_holen, public.meldung_ergebnis to service_role;
grant execute on function public.push_schluessel, public.push_anmelden, public.push_abmelden, public.meldung_testen, public.meldung_stand to authenticated;

-- Boxen, die beim Einschalten schon länger weg sind (alte Testboxen), gelten als bekannt und lösen keine Meldung aus.
insert into public.ausfaelle (betrieb_id, bildschirm_id, seit)
  select betrieb_id, id, zuletzt from public.bildschirme where betrieb_id is not null and zuletzt < now() - interval '1 hour';

-- ---------- Zeitgeber ----------
select cron.schedule('ausfall-pruefen', '* * * * *', 'select public.ausfall_pruefen()');
select cron.schedule('ausfall-aufraeumen', '17 3 * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  delete from public.ausfaelle where zurueck < now() - interval '90 days';
  delete from public.meldungen where erstellt < now() - interval '90 days';
$$);
