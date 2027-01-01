// ============================================================
// pre-reserve — Enregistre une pré-réservation ET envoie par
// email une copie EXACTE du récapitulatif WhatsApp (même constructeur).
// Idempotent (clé client) : un double clic ne crée pas de doublon.
// Variables Netlify requises :
//   BREVO_API_KEY          — clé API Brevo (https://www.brevo.com, gratuit 300/jour)
//   BOOKING_EMAIL_TO       — destinataire (défaut : johannbillard97230@gmail.com)
//   NETLIFY_BLOBS_SITE_ID  — Site ID Netlify (fix MissingBlobsEnvironmentError)
//   NETLIFY_BLOBS_TOKEN    — personal access token Netlify (fix MissingBlobsEnvironmentError)
// ============================================================

import { getStore } from '@netlify/blobs';
import { buildBookingMessage, BookingData } from '../../src/lib/bookingMessage';

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const RECIPIENT = process.env.BOOKING_EMAIL_TO || 'johannbillard97230@gmail.com';
const STORE_NAME = 'pre-reservations';

// Fix MissingBlobsEnvironmentError : si le runtime n'injecte pas le contexte
// Blobs automatiquement, on passe siteID + token explicitement (variables Netlify).
function getPreReservationsStore() {
  const siteID = process.env.NETLIFY_BLOBS_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;
  if (siteID && token) {
    return getStore({ name: STORE_NAME, siteID, token });
  }
  return getStore(STORE_NAME);
}

function isValidBooking(data: any): data is BookingData {
  if (!data || typeof data !== 'object') return false;
  const required = ['firstName','lastName','email','startDate','endDate','startTime','endTime','returnFlightNumber','billingAddress','billingPostalCode','billingCity'];
  for (const f of required) {
    if (typeof data[f] !== 'string' || data[f].trim() === '') return false;
  }
  const days = Number(data.days);
  const price = Number(data.price);
  if (!Number.isInteger(days) || days < 1 || days > 60) return false;
  if (!Number.isFinite(price) || price < 0 || price > 100000) return false;
  return true;
}

// Envoie via Brevo. "accepted" = l'API a accepté l'envoi (≠ livraison confirmée).
async function sendBrevo(message: string, subject: string): Promise<{ accepted: boolean; messageId?: string; error?: string }> {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) return { accepted: false, error: 'BREVO_API_KEY manquante' };

  const response = await fetch(BREVO_URL, {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Free Day Parking Beauvais', email: 'no-reply@freedayparkingbeauvais.com' },
      to: [{ email: RECIPIENT }],
      subject,
      textContent: message,
    }),
  });

  if (!response.ok) {
    return { accepted: false, error: `Brevo HTTP ${response.status} : ${(await response.text()).slice(0, 300)}` };
  }
  const result: any = await response.json().catch(() => ({}));
  return { accepted: true, messageId: result.messageId };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const handler = async (event: any) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  let data: BookingData & { prepId?: string };
  try {
    data = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, body: 'JSON invalide' };
  }

  if (!isValidBooking(data)) {
    console.error('[FDP-PRERESERVE] payload invalide rejeté');
    return { statusCode: 400, body: 'Payload invalide' };
  }

  const id =
    typeof data.prepId === 'string' && data.prepId.trim().length >= 8
      ? data.prepId.trim()
      : 'srv-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);

  const store = getPreReservationsStore();

  // ── IDEMPOTENCE : déjà enregistrée (double clic / retry) → on ne refait rien. ──
  const existing: any = await store.get(id, { type: 'json' }).catch(() => null);
  if (existing) {
    console.info(`[FDP-PRERESERVE] doublon ignoré pour ${id} (statut email : ${existing.email?.status})`);
    return { statusCode: 200, body: JSON.stringify({ ok: true, duplicate: true, id, emailStatus: existing.email?.status }) };
  }

  // ── 1) ENREGISTREMENT AVANT toute notification. ──
  const record: any = {
    id,
    createdAt: new Date().toISOString(),
    whatsapp: 'prepared',
    email: { status: 'pending' },
    data,
  };
  await store.setJSON(id, record);
  console.info(`[FDP-PRERESERVE] pré-réservation ${id} enregistrée (${data.startDate} - ${data.endDate})`);

  // ── 2) EMAIL : même constructeur que WhatsApp. 3 tentatives (2 s puis 5 s). ──
  const message = buildBookingMessage({ ...data, prepId: id });
  const subject = `Pré-réservation Free Day Parking Beauvais — ${data.firstName} ${data.lastName} (${data.startDate})`;

  let lastError: string | undefined;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = await sendBrevo(message, subject);
    if (result.accepted) {
      record.email = { status: 'accepted', messageId: result.messageId, attempts: attempt, sentAt: new Date().toISOString() };
      await store.setJSON(id, record);
      console.info(`[FDP-PRERESERVE] email accepté par Brevo pour ${id} (tentative ${attempt}, messageId ${result.messageId})`);
      return { statusCode: 200, body: JSON.stringify({ ok: true, id, emailStatus: 'accepted', messageId: result.messageId }) };
    }
    lastError = result.error;
    console.error(`[FDP-PRERESERVE] tentative ${attempt}/3 échouée pour ${id} : ${result.error}`);
    if (attempt < 3) await sleep(attempt === 1 ? 2000 : 5000);
  }

  // ── 3) ÉCHEC DÉFINITIF : demande CONSERVÉE en "pending" → renvoi horaire automatique. ──
  record.email = { status: 'pending', error: lastError, attempts: 3, lastTryAt: new Date().toISOString() };
  await store.setJSON(id, record);
  console.error(`[FDP-PRERESERVE] email en échec pour ${id} — conservé en attente de renvoi automatique`);
  return { statusCode: 200, body: JSON.stringify({ ok: true, id, emailStatus: 'pending' }) };
};
