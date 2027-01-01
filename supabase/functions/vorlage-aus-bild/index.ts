// Edge Function „vorlage-aus-bild“ (Pro): aus einem Bild eine Vorlage mit Ebenen machen.
//
// Der Vorlagen-Designer schickt ein Bild (Plakat, Flyer, alte Folie, Screenshot) als base64. Diese Funktion
// 1. prüft die Anmeldung (Konto aus dem Panel, keine Box),
// 2. bucht eine Analyse über ki_analyse_buchen() (nur Pro, Kontingent pro Monat, siehe Migration 20261121160000),
// 3. fragt Claude (Bildverständnis) und bekommt per Structured Output JSON in einem festen Schema zurück (anleitung.ts):
//    worum es geht, Hintergrund, Farben und alle Elemente (Text, Preisliste, Bild, Linien, Flächen …) mit Lage in Pixeln,
//    umgerechnet in Prozent für den Designer,
// 4. trägt Modell und Tokens ein. Klappt etwas nicht, wird die Buchung zurückgenommen.
//
// Der Designer macht daraus die eigentliche Vorlage (designer/aus-bild.ts): Farben auf die Marke abbilden,
// Kanten messen, Motive freistellen (designer/bild-ebenen.ts), Animationen vorschlagen. Der KI-Schlüssel liegt nur hier als Secret
// ANTHROPIC_API_KEY, nie im Browser. Einrichten: docs/vorlage-aus-bild.md.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   ANTHROPIC_API_KEY  Pflicht. Schlüssel aus console.anthropic.com
//   KI_MODELL          optional, Standard claude-opus-5-6 (günstiger: claude-sonnet-5-6)
//   KI_AUFWAND         optional, low | medium | high, Standard medium
import Anthropic from 'npm:@anthropic-ai/sdk@1.8.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { auftrag, SCHEMA, SYSTEM, umrechnen } from './anleitung.ts';

const MODELL = Deno.env.get('KI_MODELL') || 'claude-opus-5-6';
const AUFWAND = (Deno.env.get('KI_AUFWAND') || 'medium') as 'low' | 'medium' | 'high';
const MAX_BILD = 7_000_000;   // Zeichen base64, etwa 5 MB. Der Designer schickt höchstens 2576 px, also weit darunter.
const ZEIT = 140_000;         // Supabase beendet eine Anfrage nach 150 Sekunden ohne Antwort. Vorher selbst sauber abbrechen.
const ARTEN = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const antwort = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fehler = (status: number, code: string, text: string) => antwort(status, { fehler: code, text });

// Neue Schlüssel (sb_publishable/sb_secret) mit Rückfall auf die alten anon/service_role.
function schluessel(neu: string, alt: string) {
  try { const k = JSON.parse(Deno.env.get(neu) || '{}').default; if (k) return k as string; } catch (_) { /* alt nehmen */ }
  return Deno.env.get(alt) || '';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fehler(405, 'KI_METHODE', 'Nur POST.');

  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return fehler(401, 'KI_NICHT_ANGEMELDET', 'Bitte zuerst anmelden.');
  const url = Deno.env.get('SUPABASE_URL')!;
  const nutzer = createClient(url, schluessel('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: wer, error: werFehler } = await nutzer.auth.getUser(auth.slice(7));
  if (werFehler || !wer?.user || wer.user.is_anonymous) return fehler(401, 'KI_NICHT_ANGEMELDET', 'Bitte mit deinem ShowCube-Konto anmelden.');

  let body: { bild?: string; medientyp?: string; breite?: number; hoehe?: number };
  try { body = await req.json(); } catch (_) { return fehler(400, 'KI_ANFRAGE', 'Die Anfrage ist kein JSON.'); }
  const bild = (body.bild || '').replace(/^data:[^,]+,/, '');
  const typ = (ARTEN as readonly string[]).includes(body.medientyp || '') ? body.medientyp as typeof ARTEN[number] : null;
  if (!bild || !typ) return fehler(400, 'KI_ANFRAGE', 'Bild fehlt oder hat ein unbekanntes Format (JPEG, PNG, WebP, GIF).');
  if (bild.length > MAX_BILD) return fehler(413, 'KI_ZU_GROSS', 'Das Bild ist zu groß.');

  const breite = Math.round(body.breite || 0), hoehe = Math.round(body.hoehe || 0);
  if (!(breite > 0 && hoehe > 0)) return fehler(400, 'KI_ANFRAGE', 'Breite und Höhe des Bildes fehlen.');

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) return fehler(503, 'KI_NICHT_EINGERICHTET', 'Die KI ist noch nicht eingerichtet (Schlüssel fehlt).');

  // Pro und Kontingent prüfen, Analyse buchen.
  const { data: buchung, error: bFehler } = await nutzer.rpc('ki_analyse_buchen');
  if (bFehler) {
    const code = (bFehler.message.match(/KI_[A-Z_]+/) || ['KI_FEHLER'])[0];
    const status = code === 'KI_KONTINGENT' ? 429 : code === 'KI_NICHT_ANGEMELDET' ? 401 : 403;
    return fehler(status, code, bFehler.message);
  }
  const admin = createClient(url, schluessel('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const zuruecknehmen = () => admin.from('ki_analysen').delete().eq('id', buchung.id);

  try {
    const claude = new Anthropic({ apiKey: key });
    // Rückfall auf ein anderes Modell, falls das erste ablehnt (nur bei Modellen, die das kennen).
    const rueckfall = /^claude-(opus-5|sonnet-5-[56]|fable-5)/.test(MODELL) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {};
    const msg = await claude.beta.messages.stream({
      model: MODELL,
      max_tokens: 32000,
      ...rueckfall,
      thinking: { type: 'adaptive' },
      output_config: { effort: AUFWAND, format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: typ, data: bild } },
          { type: 'text', text: auftrag(breite, hoehe) },
        ],
      }],
    }, { signal: AbortSignal.timeout(ZEIT) }).finalMessage();

    if (msg.stop_reason === 'refusal') { await zuruecknehmen(); return fehler(422, 'KI_ABGELEHNT', 'Die KI hat dieses Bild nicht bearbeitet.'); }
    if (msg.stop_reason === 'max_tokens') { await zuruecknehmen(); return fehler(422, 'KI_ZU_VIEL', 'Das Bild hat zu viele Elemente.'); }
    // Neuere Modelle melden so, dass die Antwort nicht ins Schema passt. Dann kann das JSON abgeschnitten sein.
    if ((msg.stop_reason as string) === 'schema_enforcement_failed') throw new Error('Die Antwort passte nicht ins Schema');
    const roh = JSON.parse(msg.content.map(b => b.type === 'text' ? b.text : '').join(''));
    if (!Array.isArray(roh.elemente)) throw new Error('Antwort ohne Elemente');
    const erkennung = umrechnen(roh, breite, hoehe);

    await admin.from('ki_analysen').update({ ok: true, modell: msg.model, tokens_ein: msg.usage.input_tokens, tokens_aus: msg.usage.output_tokens }).eq('id', buchung.id);
    return antwort(200, { erkennung, rest: buchung.rest, modell: msg.model });
  } catch (e) {
    await zuruecknehmen();
    console.error('vorlage-aus-bild', e);
    if (e instanceof Anthropic.APIUserAbortError) return fehler(504, 'KI_ZU_LANGE', 'Die KI hat zu lange gebraucht. Bitte noch einmal versuchen.');
    const status = e instanceof Anthropic.RateLimitError ? 503 : 502;
    // Admins (rest = null) sehen den genauen Grund, Kunden nur einen neutralen Hinweis.
    if (buchung.rest == null) {
      const text = e instanceof Error ? e.message : String(e);
      if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(text)) {
        return fehler(402, 'KI_GUTHABEN', 'Das Guthaben im Anthropic-Konto ist aufgebraucht. Unter console.anthropic.com → Plans & Billing aufladen.');
      }
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
        return fehler(502, 'KI_SCHLUESSEL', 'Anthropic lehnt den Schlüssel ab. ANTHROPIC_API_KEY in Supabase (Edge Functions → Secrets) prüfen.');
      }
      return fehler(status, 'KI_FEHLER', 'Die KI ist gerade nicht erreichbar: ' + text.slice(0, 300));
    }
    return fehler(status, 'KI_FEHLER', 'Die KI ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.');
  }
});
