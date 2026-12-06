// Hält das Supabase-Projekt im Free-Plan wach. Läuft zweimal am Tag im Workflow „Supabase wachhalten“
// (.github/workflows/keepalive.yml). Anleitung: docs/backend.md
//
// Supabase pausiert ein Free-Projekt, das über 7 Tage zu wenig Zugriffe hat. Laut Supabase reichen „ein paar Anfragen
// pro Tag“ (https://supabase.com/docs/guides/platform/free-project-pausing). Bis zum 6.12.2026 hat der Workflow nur alle
// zwei Tage einmal gelesen. Das war zu wenig: Das Projekt wurde pausiert, obwohl jeder Lauf grün war.
//
// 1. Schreibt dreimal einen Zufallswert in die Tabelle keepalive (Funktion wachhalten) und liest ihn jedes Mal wieder aus.
//    Dafür reicht der öffentliche Schlüssel aus shared/backend.json.
// 2. Fragt mit dem Secret SUPABASE_ACCESS_TOKEN bei Supabase nach, ob das Projekt läuft, und startet ein pausiertes
//    Projekt neu. Gilt der Token nicht mehr, sagt es das: Dann gehen auch die Deploys im Workflow „Backend“ nicht.
// 3. Meldet ein Problem als Issue im Repo (GitHub schickt dazu eine Mail) und schließt es, sobald wieder alles läuft.
// Rot wird der Lauf, wenn die Datenbank nicht richtig antwortet. Ein abgelaufener Token allein gibt eine Warnung und das Issue.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const TITEL = 'Supabase wachhalten: Bitte nachsehen';
const warte = ms => new Promise(r => setTimeout(r, ms));
const kurz = r => `${r.status || 'keine Verbindung'} ${String(r.text || '').slice(0, 200)}`.trim();

/** fetch mit Wiederholungen bei Netzfehlern, 429 und 5xx. Gibt { ok, status, text, json } zurück, wirft nie. */
async function anfrage(url, init, { versuche = 4, pause = 10_000 } = {}) {
  let r = { ok: false, status: 0, text: '' };
  for (let i = 1; i <= versuche; i++) {
    try {
      const a = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
      r = { ok: a.ok, status: a.status, text: await a.text() };
      if (a.ok || (a.status < 500 && a.status !== 429)) break;
    } catch (e) {
      r = { ok: false, status: 0, text: String((e && e.cause && (e.cause.code || e.cause.message)) || (e && e.message) || e) };
    }
    if (i < versuche) await warte(pause);
  }
  try { r.json = JSON.parse(r.text); } catch { r.json = undefined; }
  return r;
}

/** Was im Issue und in der Warnung steht. Leer, wenn alles in Ordnung ist. */
export function problemText({ gut, runden, fehler, status, token, neustart, projekt }) {
  const t = [];
  const dashboard = projekt ? `im Supabase-Dashboard (https://supabase.com/dashboard/project/${projekt})` : 'im Supabase-Dashboard';
  if (gut < runden) {
    t.push(`Die Datenbank hat nur ${gut} von ${runden} Runden aus Schreiben und Lesen geschafft (${fehler}).`);
    if (status === 'INACTIVE') {
      t.push(neustart === 'ja'
        ? 'Das Projekt war pausiert. Der Workflow hat es neu gestartet, in ein paar Minuten läuft es wieder. Wurde in der Zeit etwas an der Datenbank gemergt, danach den fehlgeschlagenen Lauf von „Backend“ neu starten.'
        : `Das Projekt ist pausiert, und der Neustart ${neustart || 'war nicht möglich'}. Bitte ${dashboard} „Restore project“ klicken.`);
    } else if (status) {
      t.push(status === 'ACTIVE_HEALTHY'
        ? 'Bei Supabase läuft das Projekt (ACTIVE_HEALTHY). Dann fehlt oft eine Datenbank-Änderung: den letzten Lauf von „Backend“ ansehen.'
        : `Bei Supabase steht das Projekt auf ${status}.`);
    } else {
      t.push(`Ob das Projekt pausiert ist, konnte der Workflow nicht prüfen. Bitte ${dashboard} nachsehen und es dort mit „Restore project“ wieder starten.`);
    }
  }
  if (token === 'ungültig') {
    t.push('Der Supabase-Token (Secret SUPABASE_ACCESS_TOKEN) gilt nicht mehr. Ohne ihn gehen die Deploys im Workflow „Backend“ nicht, und ein pausiertes Projekt startet nicht von selbst neu. Unter https://supabase.com/dashboard/account/tokens einen neuen Token anlegen und das Secret ersetzen.');
  }
  return t.join(' ');
}

/**
 * Ein Lauf. o: { backend: {url, key}, accessToken, projekt, githubToken, repo, githubApi, lauf, anleitung,
 *   supabaseApi, runden = 3, abstand (ms zwischen den Runden), netz: { versuche, pause }, log }
 */
export async function wachhalten(o) {
  const { backend, accessToken, projekt, runden = 3, abstand = 20_000, netz = {}, log = console.log } = o;
  const supabaseApi = o.supabaseApi || 'https://api.supabase.com';

  // 1. Schreiben und wieder lesen
  let gut = 0, fehler = '';
  for (let runde = 1; runde <= runden; runde++) {
    const wert = randomBytes(16).toString('hex');
    const s = await anfrage(`${backend.url}/rest/v1/rpc/wachhalten`, {
      method: 'POST', headers: { apikey: backend.key, 'content-type': 'application/json' }, body: JSON.stringify({ p_wert: wert }),
    }, netz);
    if (!s.ok || s.json !== wert) { fehler = `Schreiben: ${kurz(s)}`; break; }
    const l = await anfrage(`${backend.url}/rest/v1/keepalive?select=wert`, { headers: { apikey: backend.key } }, netz);
    if (!l.ok || !Array.isArray(l.json) || !l.json[0] || l.json[0].wert !== wert) { fehler = `Lesen: ${kurz(l)}`; break; }
    gut++;
    log(`Runde ${runde}: Zufallswert ${wert.slice(0, 6)}… geschrieben und wieder gelesen`);
    if (runde < runden) await warte(abstand);
  }
  if (fehler) log(`Runde ${gut + 1}: ${fehler}`);

  // 2. Läuft das Projekt? Pausiert: neu starten.
  let status = '', token = 'nicht eingerichtet', neustart = '';
  if (accessToken && projekt) {
    const auth = { authorization: `Bearer ${accessToken}` };
    const p = await anfrage(`${supabaseApi}/v1/projects/${projekt}`, { headers: auth }, netz);
    if (p.ok && p.json && p.json.status) { token = 'gültig'; status = String(p.json.status); }
    else token = p.status === 401 || p.status === 403 ? 'ungültig' : `nicht prüfbar (${kurz(p)})`;
    log(`Projekt laut Supabase: ${status || 'unbekannt'}, Token ${token}`);
    if (status === 'INACTIVE') {
      const n = await anfrage(`${supabaseApi}/v1/projects/${projekt}/restore`, { method: 'POST', headers: auth }, netz);
      neustart = n.ok ? 'ja' : `ging nicht (${kurz(n)})`;
      log(`Neustart: ${neustart}`);
    }
  } else log('Ohne SUPABASE_ACCESS_TOKEN und SUPABASE_PROJECT_ID: Status und Neustart übersprungen');

  const rot = gut < runden;
  const problem = problemText({ gut, runden, fehler, status, token, neustart, projekt });
  if (problem) log(`${rot ? '::error::' : '::warning::'}${problem}`);

  // 3. Issue anlegen, ergänzen oder schließen
  let issue = '';
  if (o.githubToken && o.repo) {
    const gh = (pfad, init = {}) => anfrage(`${o.githubApi || 'https://api.github.com'}/repos/${o.repo}${pfad}`, {
      ...init,
      headers: { authorization: `Bearer ${o.githubToken}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28',
        'user-agent': 'showcube-wachhalten', ...(init.body ? { 'content-type': 'application/json' } : {}) },
    }, netz);
    const liste = await gh('/issues?state=open&per_page=100');
    if (!liste.ok || !Array.isArray(liste.json)) {
      log(`::warning::Die offenen Issues ließen sich nicht lesen: ${kurz(liste)}`);
      return { gut, runden, fehler, status, token, neustart, problem, rot, issue };
    }
    const offen = liste.json.find(i => i.title === TITEL && !i.pull_request);
    const lauf = o.lauf ? `\n\nLauf: ${o.lauf}` : '';
    let r = { ok: true };
    if (problem && !offen) {
      r = await gh('/issues', { method: 'POST', body: JSON.stringify({ title: TITEL,
        body: `${problem}${lauf}\n\nWas zu tun ist: ${o.anleitung || 'docs/backend.md'}\n\nDieses Issue schließt sich von selbst, sobald wieder alles läuft.` }) });
      issue = 'angelegt';
    } else if (problem && rot) {
      // Nur bei einem roten Lauf ergänzen. Ein abgelaufener Token allein soll nicht zweimal am Tag melden.
      r = await gh(`/issues/${offen.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `${problem}${lauf}` }) });
      issue = 'ergänzt';
    } else if (!problem && offen) {
      r = await gh(`/issues/${offen.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `Supabase antwortet wieder, alles in Ordnung.${lauf}` }) });
      if (r.ok) r = await gh(`/issues/${offen.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'completed' }) });
      issue = 'geschlossen';
    }
    const tun = { angelegt: 'anlegen', 'ergänzt': 'ergänzen', geschlossen: 'schließen' }[issue];
    if (!r.ok) log(`::warning::Das Issue ließ sich nicht ${tun}: ${kurz(r)}`);
    else if (issue) log(`Issue ${issue}`);
  }
  return { gut, runden, fehler, status, token, neustart, problem, rot, issue };
}

// Aufruf im Workflow: node scripts/supabase-wachhalten.mjs
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const e = process.env;
  const backend = JSON.parse(await readFile(resolve(import.meta.dirname, '..', 'shared/backend.json'), 'utf8'));
  const r = await wachhalten({
    backend, accessToken: e.SUPABASE_ACCESS_TOKEN, projekt: e.SUPABASE_PROJECT_ID,
    githubToken: e.GITHUB_TOKEN, repo: e.GITHUB_REPOSITORY, githubApi: e.GITHUB_API_URL,
    lauf: e.GITHUB_RUN_ID ? `${e.GITHUB_SERVER_URL}/${e.GITHUB_REPOSITORY}/actions/runs/${e.GITHUB_RUN_ID}` : '',
    anleitung: e.GITHUB_REPOSITORY ? `${e.GITHUB_SERVER_URL}/${e.GITHUB_REPOSITORY}/blob/HEAD/docs/backend.md#wachhalten-supabase-darf-das-projekt-nicht-pausieren` : '',
  });
  process.exit(r.rot ? 1 : 0);
}
