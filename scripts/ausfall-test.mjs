// Prüft die Ausfall-Meldung von Anfang bis Ende gegen einen laufenden Supabase-Server (lokal: `npm run backend:start`).
// Aufruf: node scripts/ausfall-test.mjs
// Echt sind Datenbank, Zeitgeber, der Aufruf der Edge Function und die Function selbst. Nachgestellt sind nur das Postfach
// (kleiner SMTP-Server) und der Push-Dienst. Beide laufen hier im Skript, die Push-Nachricht wird wie im Browser entschlüsselt.
import { createClient } from '@supabase/supabase-js';
import { execFile, execFileSync, execSync, spawn } from 'node:child_process';
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { createServer as http } from 'node:http';
import { createServer as tcp } from 'node:net';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { einrichtenSql, vapidSchluessel } from './ausfall-einrichten.mjs';

const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const URL_ = env.API_URL, KEY = env.PUBLISHABLE_KEY || env.ANON_KEY, FN = URL_ + '/functions/v1/ausfall-meldung';
const neu = () => createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const ok = (r, was) => { if (r.error) throw new Error(was + ': ' + r.error.message); return r.data; };
const sql = q => execFileSync('docker', ['exec', '-i', 'supabase_db_showcube', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'], { input: q, encoding: 'utf8' }).trim();
const warte = ms => new Promise(r => setTimeout(r, ms));
async function bis(fn, was, ms = 15000) { const ende = Date.now() + ms; for (;;) { const w = await fn(); if (w) return w; if (Date.now() > ende) throw new Error('Zu lange gewartet: ' + was); await warte(200); } }
let n = 0; const check = (name, fn) => { n++; return fn().then(() => console.log('✓', name), e => { console.error('✗', name, '\n ', e.message); process.exitCode = 1; }); };
const stamp = Date.now().toString(36);

// ---------- Postfach (SMTP) ----------
const mails = []; let postKaputt = false;
const smtp = tcp(s => {
  let puffer = '', daten = false, mail = { an: [], roh: '' };
  s.on('error', () => {}); s.write('220 test\r\n');
  s.on('data', d => {
    puffer += d.toString('utf8');
    for (;;) {
      if (daten) { const e = puffer.indexOf('\r\n.\r\n'); if (e < 0) return; mail.roh = puffer.slice(0, e); puffer = puffer.slice(e + 5); daten = false; mails.push(mail); mail = { an: [], roh: '' }; s.write('250 ok\r\n'); continue; }
      const e = puffer.indexOf('\r\n'); if (e < 0) return;
      const z = puffer.slice(0, e); puffer = puffer.slice(e + 2);
      if (/^EHLO/i.test(z)) s.write('250-test\r\n250 AUTH PLAIN\r\n');
      else if (/^AUTH/i.test(z)) s.write(postKaputt ? '535 falsch\r\n' : '235 ok\r\n');
      else if (/^RCPT TO:/i.test(z)) { mail.an.push(z.match(/<(.+?)>/)[1]); s.write('250 ok\r\n'); }
      else if (/^DATA/i.test(z)) { daten = true; s.write('354 los\r\n'); }
      else if (/^QUIT/i.test(z)) { s.write('221 bye\r\n'); s.end(); }
      else s.write('250 ok\r\n');
    }
  });
});
const kopf = (m, name) => { const t = m.roh.split('\r\n\r\n')[0].replace(/\r\n[ \t]+/g, ' ').split('\r\n').find(z => z.toLowerCase().startsWith(name + ':')) || '';
  return t.slice(name.length + 1).trim().replace(/\?=\s+=\?/g, '?==?').replace(/=\?UTF-8\?([QB])\?(.*?)\?=/gi, (_, a, w) => a.toUpperCase() === 'B' ? Buffer.from(w, 'base64').toString() : qp(w.replace(/_/g, ' '))); };
const qp = t => Buffer.from(t.replace(/=\r?\n/g, '').replace(/[^\x00-\x7f]/g, z => encodeURIComponent(z).replace(/%/g, '=')).replace(/=([0-9A-F]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))), 'latin1').toString('utf8');

// ---------- Push-Dienst und Handy ----------
const handy = createECDH('prime256v1'); handy.generateKeys(); const geheim = randomBytes(16);
const pushes = []; let pushStatus = 201;
const pushDienst = http((q, a) => { const t = []; q.on('data', d => t.push(d)); q.on('end', () => { pushes.push({ weg: q.url, kopf: q.headers, roh: Buffer.concat(t) }); a.writeHead(pushStatus); a.end(); }); });
/** Entschlüsselt wie der Browser (RFC 8291, aes128gcm). */
function lesen(roh) {
  const salz = roh.subarray(0, 16), l = roh[20], absender = roh.subarray(21, 21 + l), inhalt = roh.subarray(21 + l);
  const ikm = Buffer.from(hkdfSync('sha256', handy.computeSecret(absender), geheim, Buffer.concat([Buffer.from('WebPush: info\0'), handy.getPublicKey(), absender]), 32));
  const k = Buffer.from(hkdfSync('sha256', ikm, salz, 'Content-Encoding: aes128gcm\0', 16)), iv = Buffer.from(hkdfSync('sha256', ikm, salz, 'Content-Encoding: nonce\0', 12));
  const d = createDecipheriv('aes-128-gcm', k, iv); d.setAuthTag(inhalt.subarray(-16));
  const klar = Buffer.concat([d.update(inhalt.subarray(0, -16)), d.final()]);
  return JSON.parse(klar.subarray(0, klar.lastIndexOf(2)).toString());
}

await new Promise(r => smtp.listen(2525, '0.0.0.0', r)); await new Promise(r => pushDienst.listen(2526, '0.0.0.0', r));
// Edge Function starten, mit unserem Postfach statt Hostinger.
const envDatei = join(mkdtempSync(join(tmpdir(), 'ausfall-')), 'env');
writeFileSync(envDatei, 'SMTP_PASSWORT=test\nSMTP_HOST=host.docker.internal\nSMTP_PORT=2525\n' + (process.env.NPM_CONFIG_REGISTRY ? `NPM_CONFIG_REGISTRY=${process.env.NPM_CONFIG_REGISTRY}\n` : ''));
const dienst = spawn('npx', ['supabase', 'functions', 'serve', '--env-file', envDatei], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
let protokoll = ''; for (const s of [dienst.stdout, dienst.stderr]) s.on('data', d => { protokoll += d; });

const a = neu(), b = neu(), boxen = [];
const mailA = `ausfall-a-${stamp}@example.com`, mailB = `ausfall-b-${stamp}@example.com`;
let betrieb, betriebB;
const pruefen = () => sql('select public.ausfall_pruefen()');
/** Boxen so stellen, als hätten sie sich zuletzt vor so vielen Minuten gemeldet. */
const still = (min, ...ids) => sql(`update public.bildschirme set zuletzt = now() - interval '${min} minutes', gekoppelt = now() - interval '1 day' where id in (${ids.map(i => `'${i}'`).join(',')})`);
const einstellen = (c, id, alert) => c.from('betriebe').update({ einstellungen: { alert } }).eq('id', id).then(r => ok(r, 'einstellen'));
const paket = (id, rev, config) => a.from('pakete').upsert({ betrieb_id: betrieb, show_id: id, revision: rev, paket: { config } }).then(r => ok(r, 'paket'));
const uhr = min => new Date(Date.now() + min * 60000).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const offen = id => +sql(`select count(*) from public.ausfaelle where bildschirm_id = '${id}' and zurueck is null`);
const koppeln = async (c, name) => {
  const x = neu(); ok(await x.auth.signInAnonymously(), 'anon'); const i = ok(await x.rpc('box_anmelden'), 'anmelden');
  ok(await c.rpc('bildschirm_koppeln', { p_code: i.code, p_name: name, p_standort: 'Laden', p_ausrichtung: 'land', p_show_id: 'karte' }), 'koppeln');
  ok(await x.rpc('box_stand', {}), 'stand'); return { x, id: i.id };
};

// Reste eines früheren, abgebrochenen Laufs wegräumen (nur die eigenen Testkonten in der lokalen Datenbank).
const aufraeumen = () => sql(`create temp table weg as select id from auth.users where email like 'ausfall-%@example.com';
  delete from public.betriebe where id in (select betrieb_id from public.mitglieder where user_id in (select id from weg)); delete from auth.users where id in (select id from weg);
  select cron.alter_job(jobid, active := true) from cron.job where jobname = 'ausfall-pruefen'; update public.ausfall_wache set adresse = null;`);
aufraeumen();
try {
  await check('Der Zeitgeber läuft jede Minute und ohne Fehler', async () => {
    assert.equal(sql(`select schedule || ' ' || active from cron.job where jobname = 'ausfall-pruefen'`), '* * * * * true');
    await bis(() => sql('select lauf is not null from public.ausfall_wache') === 't', 'erster Durchlauf', 70000);
    assert.equal(sql(`select count(*) from cron.job_run_details d join cron.job j using (jobid) where j.jobname = 'ausfall-pruefen' and d.status = 'failed'`), '0');
    // Ab hier löst der Test die Prüfung selbst aus.
    sql(`select cron.alter_job(jobid, active := false) from cron.job where jobname = 'ausfall-pruefen'`);
  });

  ok(await a.auth.signUp({ email: mailA, password: 'geheim-123', options: { data: { betrieb: 'Café "Sole" <b>' } } }), 'signup a');
  ok(await b.auth.signUp({ email: mailB, password: 'geheim-123' }), 'signup b');
  betrieb = ok(await a.rpc('mein_betrieb'), 'a'); betriebB = ok(await b.rpc('mein_betrieb'), 'b');
  for (const name of ['Theke', 'Fenster\r\nBcc: x@example.com']) boxen.push(await koppeln(a, name));
  const [theke, fenster] = boxen.map(z => z.id);

  await check('Vor dem Einrichten: kein Versand, Test-Meldung sagt das auch', async () => {
    sql('update public.ausfall_wache set adresse = null, vapid_oeffentlich = null, vapid_privat = null');
    const r = await a.rpc('meldung_testen'); assert.match(r.error.message, /noch nicht eingerichtet/);
  });

  await check('Einrichten trägt Adresse und Push-Schlüssel ein, ein zweites Mal bleiben die Schlüssel', async () => {
    // Das Skript aus dem Workflow, die Supabase-Verwaltung ist nachgestellt und reicht das SQL an die lokale Datenbank weiter.
    const wege = [], secrets = [], api = http((q, r) => { let t = ''; q.on('data', d => { t += d; }); q.on('end', () => { wege.push(q.method + ' ' + q.url + ' ' + q.headers.authorization); if (q.url.endsWith('/secrets')) secrets.push(...JSON.parse(t)); else sql(JSON.parse(t).query); r.writeHead(201); r.end('[]'); }); });
    await new Promise(r => api.listen(0, '127.0.0.1', r));
    const lauf = () => promisify(execFile)('node', ['scripts/ausfall-einrichten.mjs'], { env: { ...process.env, SUPABASE_ACCESS_TOKEN: 'token', SUPABASE_PROJECT_ID: 'abc123', SUPABASE_SMTP_PASSWORT: `a"b'c$d`, SUPABASE_API: `http://127.0.0.1:${api.address().port}` } });
    const stand = () => sql(`select concat_ws(' ', adresse, vapid_oeffentlich, vapid_privat) from public.ausfall_wache`);
    await lauf(); const eins = stand(); await lauf(); api.close();
    assert.equal(stand(), eins); assert.deepEqual(wege, ['secrets', 'database/query', 'secrets', 'database/query'].map(w => `POST /v1/projects/abc123/${w} Bearer token`));
    assert.deepEqual(secrets[0], { name: 'SMTP_PASSWORT', value: `a"b'c$d` }, 'Passwort kommt unverändert an');
    const [adr, oeffentlich, privat] = eins.split(' '), k = { oeffentlich, privat };
    assert.equal(adr, 'https://abc123.supabase.co/functions/v1/ausfall-meldung'); assert.ok(oeffentlich && privat);
    sql(einrichtenSql('http://kong:8000/functions/v1/ausfall-meldung', await vapidSchluessel()));
    assert.equal(ok(await a.rpc('push_schluessel'), 'schluessel'), k.oeffentlich);
    assert.throws(() => einrichtenSql("x'; drop table", k));
  });

  await check('Edge Function startet und weist jeden ohne Schlüssel ab', async () => {
    await bis(() => protokoll.includes('Using supabase-edge'), 'Edge Runtime', 90000);
    await bis(async () => (await fetch(FN, { method: 'POST', headers: { 'x-showcube-wache': 'falsch' } }).catch(() => ({}))).status === 401, 'Function antwortet', 60000);
    assert.equal((await fetch(FN, { method: 'POST' })).status, 401);
  });

  if (process.exitCode) throw new Error('Ohne laufende Edge Function geht es nicht weiter:\n' + protokoll.slice(-1500));

  await check('Nur die Datenbank kommt an Meldungen, Schlüssel und Geräte', async () => {
    for (const c of [a, neu(), boxen[0].x]) {
      for (const t of ['ausfall_wache', 'meldungen', 'push_geraete']) assert.ok((await c.from(t).select('*')).error, t + ' gesperrt');
      for (const [f, p] of [['ausfall_pruefen', {}], ['meldung_anstossen', {}], ['meldungen_holen', { p_schluessel: 'x' }], ['meldung_ergebnis', { p_schluessel: 'x', p_id: 1, p_fertig: true, p_mail: true, p_push: true, p_fehler: '' }]]) assert.ok((await c.rpc(f, p)).error, f + ' gesperrt');
    }
    const g = { p_endpoint: 'https://fcm.googleapis.com/fcm/send/' + stamp, p_p256dh: handy.getPublicKey('base64url'), p_auth: geheim.toString('base64url') };
    assert.ok((await boxen[0].x.rpc('push_anmelden', g)).error, 'Box darf kein Push anmelden');
    for (const adr of ['http://fcm.googleapis.com/x', 'https://evil.example/fcm.googleapis.com/', 'https://169.254.169.254/x', 'https://fcm.googleapis.com.evil.example/x'])
      assert.ok((await a.rpc('push_anmelden', { ...g, p_endpoint: adr })).error, adr);
    for (const adr of ['https://web.push.apple.com/abc', 'https://updates.push.services.mozilla.com/wpush/v2/abc', 'https://db5p.notify.windows.com/w/?token=abc']) {
      ok(await a.rpc('push_anmelden', { ...g, p_endpoint: adr + stamp }), adr); ok(await a.rpc('push_abmelden', { p_endpoint: adr + stamp }), 'ab');
    }
    ok(await a.rpc('push_anmelden', g), 'anmelden');
    ok(await b.rpc('push_abmelden', { p_endpoint: g.p_endpoint }), 'fremd abmelden');
    assert.equal(sql(`select count(*) from public.push_geraete where endpoint = '${g.p_endpoint}'`), '1', 'fremdes Gerät bleibt');
    // Ab jetzt landet Push beim nachgestellten Dienst.
    sql(`update public.push_geraete set endpoint = 'http://host.docker.internal:2526/handy' where endpoint = '${g.p_endpoint}'`);
  });

  await check('Test-Meldung kommt als E-Mail und Push an, höchstens fünf pro Stunde', async () => {
    const id = ok(await a.rpc('meldung_testen'), 'testen');
    const st = await bis(async () => { const s = ok(await a.rpc('meldung_stand', { p_id: id }), 'stand'); return s.fertig && s; }, 'Test verschickt');
    assert.deepEqual([st.mail, st.push, st.fehler], [true, true, false]);
    assert.deepEqual(mails.map(m => m.an), [[mailA]]); assert.match(kopf(mails[0], 'subject'), /^Test: So meldet sich ShowCube/); assert.match(kopf(mails[0], 'from'), /ShowCube.*info@showcube\.de/);
    assert.equal(pushes.length, 1); assert.match(lesen(pushes[0].roh).titel, /^Test:/); assert.match(pushes[0].kopf.authorization, /^vapid t=/);
    assert.equal(ok(await b.rpc('meldung_stand', { p_id: id }), 'fremd'), null);
    sql(`insert into public.meldungen (betrieb_id, user_id, art, fertig) select betrieb_id, user_id, 'test', now() from public.meldungen, generate_series(1, 4) where id = ${id}`);
    assert.match((await a.rpc('meldung_testen')).error.message, /fünf Tests/);
    mails.length = pushes.length = 0;
  });

  await check('Kurze Aussetzer melden nichts', async () => {
    pruefen(); sql(`update public.ausfall_wache set wach_seit = now() - interval '1 day'`);
    still(8, theke); pruefen(); assert.equal(offen(theke), 0);
  });

  await check('Fallen beide Boxen aus, kommt genau eine Mail und ein Push, danach Ruhe', async () => {
    still(10.5, theke); still(9.5, fenster); pruefen();
    await bis(() => mails.length && pushes.length, 'Meldung');
    pruefen(); pruefen(); await warte(800);
    assert.equal(mails.length, 1); assert.equal(pushes.length, 1);
    assert.equal(kopf(mails[0], 'subject'), '2 Bildschirme sind offline – Café "Sole" <b>');
    const t = qp(mails[0].roh); assert.match(t, /„Theke“ \(Laden\), zuletzt /); assert.ok(!/^Bcc:/mi.test(mails[0].roh), 'keine eingeschmuggelte Kopfzeile');
    assert.deepEqual(mails[0].an, [mailA]);
    const p = lesen(pushes[0].roh); assert.equal(p.titel, '2 Bildschirme sind offline'); assert.match(p.text, /Theke/); assert.equal(p.url, 'panel.html#screens');
    const [z] = await bis(async () => { const r = ok(await a.from('ausfaelle').select('*').eq('bildschirm_id', theke), 'panel'); return r[0].gemeldet && r; }, 'gemeldet eingetragen');
    assert.equal(z.weg, 'E-Mail und Push'); assert.equal(ok(await b.from('ausfaelle').select('*'), 'b').length, 0, 'andere Betriebe sehen nichts');
    mails.length = pushes.length = 0;
  });

  await check('Meldet sich eine Box wieder, kommt „wieder da“, die andere bleibt offen', async () => {
    ok(await boxen[0].x.rpc('box_stand', {}), 'herzschlag'); pruefen();
    await bis(() => mails.length && pushes.length, 'wieder da');
    assert.match(kopf(mails[0], 'subject'), /^Bildschirm „Theke“ ist wieder da/); assert.match(lesen(pushes[0].roh).text, /^War 1\d Minuten weg/);
    assert.equal(offen(theke), 0); assert.equal(offen(fenster), 1);
    mails.length = pushes.length = 0;
  });

  await check('Nachts laut Zeitplan und am Ruhetag bleibt es still, nach dem Aufwachen gilt wieder die Wartezeit', async () => {
    const heute = +sql(`select extract(dow from now() at time zone 'Europe/Berlin')::int`), gestern = +sql(`select extract(dow from (now() - interval '1 day') at time zone 'Europe/Berlin')::int`);
    still(300, theke);
    await paket('karte', 1, { offOn: true, offFrom: uhr(-120), offTo: uhr(60) }); pruefen(); assert.equal(offen(theke), 0, 'aus laut Zeitplan');
    await paket('karte', 2, { offOn: true, offFrom: uhr(-120), offTo: uhr(-4) }); pruefen(); assert.equal(offen(theke), 0, 'eben erst aufgewacht');
    await paket('karte', 3, { offOn: false, offDays: [heute, gestern] }); pruefen(); assert.equal(offen(theke), 0, 'Ruhetag');
    await paket('karte', 4, { offOn: true, offFrom: uhr(-120), offTo: uhr(-15) }); pruefen(); assert.equal(offen(theke), 1, 'seit 15 Minuten wach');
    await bis(() => mails.length && pushes.length, 'Meldung'); mails.length = pushes.length = 0;
  });

  await check('Kaputte Einstellungen eines Betriebs halten die Prüfung nicht auf', async () => {
    const f = await koppeln(b, 'Kaputt'); boxen.push(f);
    ok(await b.from('pakete').upsert({ betrieb_id: betriebB, show_id: 'karte', revision: 1, paket: { config: { offOn: true, offFrom: 'quatsch', offTo: '99:99', offDays: 'x' } } }), 'paket b');
    ok(await b.from('betriebe').update({ einstellungen: { alert: { on: 'ja', after: 'gleich', to: 7 } } }).eq('id', betriebB), 'b');
    still(11, f.id); pruefen(); assert.equal(offen(f.id), 1);
    await bis(() => mails.length, 'Meldung an b'); assert.deepEqual(mails[0].an, [mailB]); mails.length = 0;
  });

  await check('Stand die Prüfung still (Server pausiert), beginnt die Wartezeit neu', async () => {
    ok(await boxen[0].x.rpc('box_stand', {}), 'herzschlag'); pruefen(); await bis(() => mails.length && pushes.length, 'wieder da'); mails.length = pushes.length = 0;
    still(60, theke); sql(`update public.ausfall_wache set lauf = now() - interval '1 hour'`); pruefen(); assert.equal(offen(theke), 0);
    sql(`update public.ausfall_wache set wach_seit = now() - interval '1 day'`);
  });

  await check('Ausgeschaltet kommt nichts, „nur Push“ schickt keine Mail, ohne erreichbares Gerät doch', async () => {
    await einstellen(a, betrieb, { on: false, after: 10, to: 'E-Mail und Push' }); pruefen(); assert.equal(offen(theke), 0);
    await einstellen(a, betrieb, { on: true, after: 5, to: 'nur Push aufs Handy' }); pruefen();
    await bis(() => sql(`select weg from public.ausfaelle where bildschirm_id = '${theke}' and zurueck is null`) === 'Push', 'nur Push'); assert.equal(mails.length, 0); assert.equal(pushes.length, 1);
    // Das Handy hat die App gelöscht: Der Push-Dienst sagt 410, das Gerät fliegt raus, die Nachricht kommt per E-Mail.
    pushStatus = 410; ok(await boxen[0].x.rpc('box_stand', {}), 'herzschlag'); pruefen();
    await bis(() => mails.length, 'Ersatz per E-Mail'); assert.match(kopf(mails[0], 'subject'), /wieder da/);
    await bis(() => sql(`select count(*) from public.push_geraete g join auth.users u on u.id = g.user_id where u.email = '${mailA}'`) === '0', 'Gerät entfernt');
    mails.length = pushes.length = 0;
  });

  await check('Streikt das Postfach, bleibt die Meldung offen und geht beim nächsten Versuch raus', async () => {
    postKaputt = true; still(20, theke); pruefen();
    await bis(() => sql(`select count(*) from public.meldungen where fertig is null and versuche = 1 and fehler like 'E-Mail:%' and betrieb_id = '${betrieb}'`) === '1', 'Fehler eingetragen');
    assert.equal(sql(`select gemeldet is null from public.ausfaelle where bildschirm_id = '${theke}' and zurueck is null`), 't', 'nicht als gemeldet geführt');
    postKaputt = false; pruefen(); await warte(500); assert.equal(mails.length, 0, 'nicht sofort wieder');
    sql(`update public.meldungen set naechster = now() where fertig is null`); pruefen();
    await bis(() => mails.length, 'zweiter Versuch'); assert.match(kopf(mails[0], 'subject'), /„Theke“ ist offline/);
  });

  await check('Gelöschtes Konto nimmt Ausfälle, Meldungen und Geräte mit', async () => {
    sql(`delete from public.betriebe where id = '${betrieb}'`);
    assert.equal(sql(`select (select count(*) from public.ausfaelle where betrieb_id = '${betrieb}') + (select count(*) from public.meldungen where betrieb_id = '${betrieb}')`), '0');
  });
} finally {
  aufraeumen();
  try { process.kill(-dienst.pid); } catch { /* schon beendet */ }
  smtp.close(); pushDienst.close();
}
if (process.exitCode) console.log(protokoll.split('\n').filter(z => /error|Meldung|warn/i.test(z)).slice(-15).join('\n'));
console.log(process.exitCode ? '\nFehler gefunden.' : `\nAlle ${n} Prüfungen der Ausfall-Meldung bestanden.`);
process.exit();
