// Edge Function „ausfall-meldung“: verschickt fällige Meldungen (Bildschirm ausgefallen, wieder da, Test) per E-Mail und Web-Push.
//
// Aufgerufen wird sie nur von der Datenbank (meldung_anstossen() in der Migration 20261231210000). Die weist sich mit
// einem Zufallsschlüssel im Kopf „x-showcube-wache“ aus, den nur sie kennt. Ohne ihn gibt es weder Daten noch Versand.
// Klappt der Versand nicht, bleibt die Meldung offen und ein späterer Aufruf probiert es noch einmal.
//
// Secrets (setzt der Workflow „Backend“ beim Ausrollen):
//   SMTP_PASSWORT   Passwort des Postfachs info@showcube.de, dasselbe wie für die Bestätigungsmails
//   SMTP_HOST, SMTP_PORT, SMTP_NUTZER   optional, Standard ist das Hostinger-Postfach. Supabase sperrt 25 und 587, 465 geht.
import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@11.4.1';
import * as webpush from 'npm:web-push@4.0.0';
import { type Meldung, nachricht, type Nachricht } from './nachricht.ts';

type Geraet = { id: string; endpoint: string; p256dh: string; auth: string };
type Auftrag = Meldung & { id: number; mail: boolean; mail_ok: boolean; push_ok: boolean; empfaenger: string[]; geraete: Geraet[] };

// Neue Schlüssel (sb_secret) mit Rückfall auf den alten service_role.
function dienstSchluessel() {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default; if (k) return k as string; } catch (_) { /* alt nehmen */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, dienstSchluessel(), { auth: { persistSession: false } });
const antwort = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const grund = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);

const nutzer = Deno.env.get('SMTP_NUTZER') || 'info@showcube.de', port = +(Deno.env.get('SMTP_PORT') || 465);
let post: ReturnType<typeof nodemailer.createTransport> | null = null;
async function mailen(an: string[], n: Nachricht) {
  const pass = Deno.env.get('SMTP_PASSWORT');
  if (!pass) throw new Error('Secret SMTP_PASSWORT fehlt');
  if (!an.length) throw new Error('kein Konto mit bestätigter E-Mail');
  post ??= nodemailer.createTransport({ host: Deno.env.get('SMTP_HOST') || 'smtp.hostinger.com', port, secure: port === 465, auth: { user: nutzer, pass }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000 });
  // Jede Person bekommt ihre eigene Mail, so sieht niemand die Adressen der anderen.
  const r = await Promise.allSettled(an.map(to => post!.sendMail({ from: { name: 'ShowCube', address: nutzer }, to, subject: n.betreff, text: n.text, html: n.html, headers: { 'Auto-Submitted': 'auto-generated' } })));
  const fehler = r.filter(x => x.status === 'rejected') as PromiseRejectedResult[];
  // Ging sie an mindestens eine Person raus, gilt sie als verschickt. Sonst bekämen die anderen sie beim nächsten Versuch doppelt.
  if (fehler.length === r.length) throw fehler[0].reason;
  if (fehler.length) console.error('Mail an', fehler.length, 'von', r.length, 'Empfängern gescheitert:', grund(fehler[0].reason));
}

async function pushen(geraete: Geraet[], n: Nachricht, vapid: { oeffentlich: string; privat: string }) {
  let ok = 0; const tot: string[] = [], fehler: string[] = [];
  await Promise.all(geraete.map(async g => {
    try {
      const r = webpush.generateRequestDetails({ endpoint: g.endpoint, keys: { p256dh: g.p256dh, auth: g.auth } }, JSON.stringify(n.push),
        { TTL: 6 * 3600, urgency: 'high', vapidDetails: { subject: 'mailto:' + nutzer, publicKey: vapid.oeffentlich, privateKey: vapid.privat } });
      const a = await fetch(r.endpoint, { method: 'POST', headers: r.headers as Record<string, string>, body: r.body as unknown as BodyInit, redirect: 'manual', signal: AbortSignal.timeout(15000) });
      await a.body?.cancel();
      if (a.ok) ok++; else if (a.status === 404 || a.status === 410) tot.push(g.id); else fehler.push('Push-Dienst antwortet ' + a.status);
    } catch (e) { fehler.push('Push: ' + grund(e)); }
  }));
  return { ok: ok > 0, tot, fehler };
}

async function verschicken(a: Auftrag, vapid: { oeffentlich: string | null; privat: string | null }) {
  const n = nachricht(a), fehler: string[] = [];
  let mail = false, push = false, tot: string[] = [];
  if (a.geraete.length) {
    if (vapid.oeffentlich && vapid.privat) { const r = await pushen(a.geraete, n, vapid as { oeffentlich: string; privat: string }); push = r.ok; tot = r.tot; fehler.push(...r.fehler); }
    else fehler.push('Push-Schlüssel fehlen');
  }
  // E-Mail, wenn eingestellt. Und als Ersatz, wenn „nur Push“ gewählt ist, aber kein Gerät erreichbar war.
  const mailNoetig = a.mail || (!a.mail_ok && !a.push_ok && !push);
  if (mailNoetig) try { await mailen(a.empfaenger, n); mail = true; } catch (e) { fehler.push('E-Mail: ' + grund(e)); }
  return { p_id: a.id, p_fertig: !mailNoetig || mail, p_mail: mail, p_push: push, p_fehler: fehler.join('; ') || null, p_tot: tot };
}

Deno.serve(async req => {
  const p_schluessel = req.headers.get('x-showcube-wache');
  if (req.method !== 'POST' || !p_schluessel) return antwort(401, { fehler: 'Nur für die Datenbank' });
  const r = await db.rpc('meldungen_holen', { p_schluessel });
  if (r.error) return r.error.code === '42501' ? antwort(401, { fehler: 'Nur für die Datenbank' }) : (console.error('meldungen_holen:', r.error.message), antwort(500, { fehler: 'Datenbank' }));
  const { meldungen, vapid } = r.data as { meldungen: Auftrag[]; vapid: { oeffentlich: string | null; privat: string | null } };
  let fertig = 0;
  await Promise.all(meldungen.map(async a => {
    const e = await verschicken(a, vapid);
    if (e.p_fehler) console.error('Meldung', a.id, e.p_fehler);
    const s = await db.rpc('meldung_ergebnis', { p_schluessel, ...e });
    if (s.error) console.error('meldung_ergebnis', a.id, s.error.message); else if (e.p_fertig) fertig++;
  }));
  return antwort(200, { geholt: meldungen.length, fertig });
});
