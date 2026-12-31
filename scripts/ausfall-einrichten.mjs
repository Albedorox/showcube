// Schaltet den Versand der Ausfall-Meldung scharf: gibt der Edge Function das Passwort des Postfachs info@showcube.de
// (dasselbe wie für die Bestätigungsmails) und trägt ihre Adresse und einmalig ein Schlüsselpaar für Web-Push in die
// Tabelle ausfall_wache ein. Läuft im Workflow „Backend“ nach jedem Ausrollen, mehrfach ist kein Problem:
// Vorhandene Push-Schlüssel bleiben, sonst wären alle angemeldeten Handys abgehängt.
// Braucht SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_ID und SUPABASE_SMTP_PASSWORT. SUPABASE_API nur für den Test (nachgestellte Verwaltung).
import { webcrypto } from 'node:crypto';

/** Neues Schlüsselpaar für Web-Push (VAPID, P-256) in der Schreibweise, die Browser und Push-Dienste erwarten. */
export async function vapidSchluessel() {
  const paar = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const oeffentlich = Buffer.from(await webcrypto.subtle.exportKey('raw', paar.publicKey)).toString('base64url');
  const { d } = await webcrypto.subtle.exportKey('jwk', paar.privateKey);
  return { oeffentlich, privat: d };
}

export function einrichtenSql(adresse, { oeffentlich, privat }) {
  // Alle Werte prüfen, sie landen direkt im SQL.
  if (!/^https?:\/\/[a-z0-9_.:-]+\/functions\/v1\/ausfall-meldung$/i.test(adresse)) throw new Error('Adresse passt nicht: ' + adresse);
  for (const s of [oeffentlich, privat]) if (!/^[A-Za-z0-9_-]{40,90}$/.test(s)) throw new Error('Push-Schlüssel passt nicht');
  return `update public.ausfall_wache set adresse = '${adresse}', vapid_oeffentlich = coalesce(vapid_oeffentlich, '${oeffentlich}'), `
    + `vapid_privat = case when vapid_oeffentlich is null then '${privat}' else vapid_privat end where id = 1`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { SUPABASE_ACCESS_TOKEN: token, SUPABASE_PROJECT_ID: ref, SUPABASE_API: api = 'https://api.supabase.com' } = process.env;
  if (!token || !/^[a-z0-9]+$/.test(ref || '')) { console.error('SUPABASE_ACCESS_TOKEN oder SUPABASE_PROJECT_ID fehlt.'); process.exit(1); }
  const schicken = async (was, weg, daten) => {
    const r = await fetch(`${api}/v1/projects/${ref}/${weg}`, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(daten) });
    if (!r.ok) { console.error(`${was} ging nicht: Supabase antwortet ${r.status} ${(await r.text()).slice(0, 200)}`); process.exit(1); }
  };
  const pass = process.env.SUPABASE_SMTP_PASSWORT;
  if (pass) await schicken('Postfach-Passwort hinterlegen', 'secrets', [{ name: 'SMTP_PASSWORT', value: pass }]);
  else console.log('::warning::Secret SUPABASE_SMTP_PASSWORT fehlt: Die Ausfall-Meldung kann keine E-Mails schicken. Anleitung: docs/ausfall-meldung.md');
  await schicken('Adresse und Push-Schlüssel eintragen', 'database/query', { query: einrichtenSql(`https://${ref}.supabase.co/functions/v1/ausfall-meldung`, await vapidSchluessel()) });
  console.log('Ausfall-Meldung ist eingerichtet: Adresse und Push-Schlüssel stehen in der Datenbank.');
}
