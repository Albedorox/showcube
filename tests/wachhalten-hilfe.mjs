// Hilfen für tests/wachhalten.spec.ts: Ein kleiner Server stellt Supabase (REST und Verwaltung) und GitHub nach,
// so wie scripts/supabase-wachhalten.mjs sie anspricht. Das echte Backend spricht kein Test an.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { wachhalten, TITEL } from '../scripts/supabase-wachhalten.mjs';

export { TITEL };
/** Der Workflow, wie er auf GitHub liegt. */
export const workflow = () => readFileSync(new URL('../.github/workflows/keepalive.yml', import.meta.url), 'utf8');

/** Ausgangslage: Datenbank an, Projekt läuft, Token gilt, keine Issues. */
export const lage = (z = {}) => ({
  db: true, projekt: 'ACTIVE_HEALTHY', tokenGut: true, wert: '', werte: [], aufrufe: [], issues: [], neueIssues: [], kommentare: [], ...z,
});

/** Supabase (REST und Verwaltung) und GitHub auf einem Server, so wie das Skript sie anspricht. */
export async function nachstellen(l) {
  const server = createServer((req, res) => {
    let roh = '';
    req.on('data', c => { roh += c; });
    req.on('end', () => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const weg = url.pathname, art = req.method || 'GET';
      const antwort = (status, daten) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(daten)); };
      l.aufrufe.push(`${art} ${weg}`);
      if (weg.startsWith('/rest/v1/')) {
        if (req.headers.apikey !== 'oeffentlicher-schluessel') return antwort(401, { message: 'Invalid API key' });
        if (!l.db) return antwort(503, { message: 'Project paused' });
        if (art === 'POST' && weg === '/rest/v1/rpc/wachhalten') {
          const wert = JSON.parse(roh).p_wert;
          if (!/^[0-9a-f]{32}$/.test(wert)) return antwort(400, { code: '22023' });
          l.wert = wert; l.werte.push(wert);
          return antwort(200, wert);
        }
        if (art === 'GET' && weg === '/rest/v1/keepalive' && url.searchParams.get('select') === 'wert') return antwort(200, [{ wert: l.wert }]);
      }
      if (weg.startsWith('/v1/projects/ref-123')) {
        if (req.headers.authorization !== 'Bearer supabase-token' || !l.tokenGut) return antwort(401, { message: 'Unauthorized' });
        if (art === 'GET' && weg === '/v1/projects/ref-123') return antwort(200, { ref: 'ref-123', status: l.projekt });
        if (art === 'POST' && weg === '/v1/projects/ref-123/restore') { l.projekt = 'COMING_UP'; return antwort(200, {}); }
      }
      if (weg.startsWith('/repos/albedorox/showcube/issues')) {
        if (req.headers.authorization !== 'Bearer github-token') return antwort(401, { message: 'Bad credentials' });
        const nr = Number(weg.split('/')[5]);
        if (art === 'GET' && weg === '/repos/albedorox/showcube/issues') return antwort(200, l.issues.filter(i => i.state === 'open'));
        if (art === 'POST' && weg === '/repos/albedorox/showcube/issues') {
          const neu = JSON.parse(roh); l.neueIssues.push(neu);
          l.issues.push({ number: 100 + l.neueIssues.length, title: neu.title, state: 'open' });
          return antwort(201, { number: 100 + l.neueIssues.length });
        }
        if (art === 'POST' && weg.endsWith('/comments')) { l.kommentare.push(`#${nr}: ${JSON.parse(roh).body}`); return antwort(201, {}); }
        if (art === 'PATCH') { const i = l.issues.find(x => x.number === nr); if (i) i.state = JSON.parse(roh).state; return antwort(200, {}); }
      }
      antwort(404, { message: 'Nicht gefunden' });
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', () => r()));
  const basis = `http://127.0.0.1:${server.address().port}`;
  const protokoll = [];
  const lauf = () => wachhalten({
    backend: { url: basis, key: 'oeffentlicher-schluessel' }, supabaseApi: basis, githubApi: basis, repo: 'albedorox/showcube',
    accessToken: 'supabase-token', projekt: 'ref-123', githubToken: 'github-token', lauf: 'https://github.com/albedorox/showcube/actions/runs/1',
    abstand: 0, netz: { versuche: 1, pause: 0 }, log: z => protokoll.push(z),
  });
  return { lauf, protokoll, schliessen: () => new Promise(r => server.close(r)) };
}
