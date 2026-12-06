// Workflow „Supabase wachhalten“ (scripts/supabase-wachhalten.mjs, .github/workflows/keepalive.yml).
// Am 6.12.2026 war das Supabase-Projekt pausiert, obwohl der alte Workflow jedes Mal grün war: Er lief nur alle zwei Tage
// mit einer einzigen Leseanfrage. Supabase und GitHub stellt tests/wachhalten-hilfe.mjs nach, das echte Backend spricht kein Test an.
import { test, expect } from './hilfen';
// @ts-ignore: reines JavaScript-Modul ohne Typen
import { lage, nachstellen, workflow, TITEL } from './wachhalten-hilfe.mjs';

test.describe('Supabase wachhalten', () => {
  test('läuft: schreibt dreimal einen neuen Zufallswert, liest ihn wieder und bleibt grün', async () => {
    const l = lage(), s = await nachstellen(l);
    const r = await s.lauf();
    await s.schliessen();
    expect(r).toMatchObject({ gut: 3, rot: false, problem: '', status: 'ACTIVE_HEALTHY', token: 'gültig', neustart: '' });
    expect(l.werte).toHaveLength(3);
    expect(new Set(l.werte).size, 'jedes Mal ein anderer Wert').toBe(3);
    for (const w of l.werte) expect(w).toMatch(/^[0-9a-f]{32}$/);
    expect(l.aufrufe.filter(a => a === 'GET /rest/v1/keepalive'), 'jeder Wert wird wieder gelesen').toHaveLength(3);
    expect(l.aufrufe).not.toContain('POST /v1/projects/ref-123/restore');
    expect(l.neueIssues).toEqual([]);
    expect(l.kommentare).toEqual([]);
  });

  test('pausiert: startet das Projekt neu, legt ein Issue an und wird rot', async () => {
    const l = lage({ db: false, projekt: 'INACTIVE' }), s = await nachstellen(l);
    const r = await s.lauf();
    await s.schliessen();
    expect(r).toMatchObject({ gut: 0, rot: true, status: 'INACTIVE', neustart: 'ja', issue: 'angelegt' });
    expect(l.aufrufe).toContain('POST /v1/projects/ref-123/restore');
    expect(l.aufrufe.filter(a => a === 'POST /rest/v1/rpc/wachhalten'), 'nach dem ersten Fehler keine weiteren Runden').toHaveLength(1);
    expect(l.neueIssues).toHaveLength(1);
    expect(l.neueIssues[0].title).toBe(TITEL);
    expect(l.neueIssues[0].body).toContain('Das Projekt war pausiert. Der Workflow hat es neu gestartet');
    expect(l.neueIssues[0].body).toContain('Lauf: https://github.com/albedorox/showcube/actions/runs/1');
    expect(s.protokoll.some(z => z.startsWith('::error::'))).toBe(true);
  });

  test('läuft wieder: das offene Issue bekommt einen Kommentar und wird geschlossen, andere Issues bleiben', async () => {
    const l = lage({ issues: [{ number: 7, title: TITEL, state: 'open' }, { number: 8, title: 'Etwas anderes', state: 'open' }] });
    const s = await nachstellen(l);
    const r = await s.lauf();
    await s.schliessen();
    expect(r).toMatchObject({ rot: false, issue: 'geschlossen' });
    expect(l.kommentare).toEqual(['#7: Supabase antwortet wieder, alles in Ordnung.\n\nLauf: https://github.com/albedorox/showcube/actions/runs/1']);
    expect(l.issues.map(i => [i.number, i.state])).toEqual([[7, 'closed'], [8, 'open']]);
  });

  test('Supabase-Token abgelaufen: Warnung und genau ein Issue, der Lauf bleibt grün', async () => {
    const l = lage({ tokenGut: false }), s = await nachstellen(l);
    const r = await s.lauf();
    expect(r).toMatchObject({ gut: 3, rot: false, token: 'ungültig', issue: 'angelegt' });
    expect(l.neueIssues).toHaveLength(1);
    expect(l.neueIssues[0].body).toContain('Der Supabase-Token (Secret SUPABASE_ACCESS_TOKEN) gilt nicht mehr');
    expect(s.protokoll.some(z => z.startsWith('::warning::'))).toBe(true);
    // Der nächste Lauf meldet dasselbe nicht noch einmal.
    const r2 = await s.lauf();
    await s.schliessen();
    expect(r2).toMatchObject({ rot: false, issue: '' });
    expect(l.neueIssues).toHaveLength(1);
    expect(l.kommentare).toEqual([]);
  });

  test('Datenbank antwortet nicht und der Token gilt nicht: rot, mit Hinweis aufs Dashboard', async () => {
    const l = lage({ db: false, projekt: 'INACTIVE', tokenGut: false }), s = await nachstellen(l);
    const r = await s.lauf();
    await s.schliessen();
    expect(r).toMatchObject({ rot: true, token: 'ungültig', neustart: '' });
    expect(l.aufrufe).not.toContain('POST /v1/projects/ref-123/restore');
    expect(r.problem).toContain('Ob das Projekt pausiert ist, konnte der Workflow nicht prüfen');
    expect(r.problem).toContain('SUPABASE_ACCESS_TOKEN');
    expect(l.neueIssues).toHaveLength(1);
  });

  test('Workflow läuft jeden Tag mindestens zweimal und ruft das Skript auf', async () => {
    const yml: string = workflow();
    const zeiten = [...yml.matchAll(/cron:\s*'([^']+)'/g)].map(m => m[1].split(/\s+/));
    expect(zeiten.length).toBeGreaterThan(0);
    let proTag = 0;
    for (const [minute, stunde, tag, monat, wochentag] of zeiten) {
      // Der alte Plan '17 6 */2 * *' lief nur jeden zweiten Tag.
      expect([tag, monat, wochentag], 'jeden Tag, nicht nur an manchen').toEqual(['*', '*', '*']);
      expect(minute, 'eine feste Minute').toMatch(/^\d+$/);
      expect(stunde, 'Stunden als Liste wie 5,17').toMatch(/^\d+(,\d+)*$/);
      proTag += stunde.split(',').length;
    }
    expect(proTag, 'Läufe pro Tag').toBeGreaterThanOrEqual(2);
    expect(yml).toContain('run: node scripts/supabase-wachhalten.mjs');
    expect(yml).toContain('issues: write');
    expect(yml).toContain('SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}');
  });
});
