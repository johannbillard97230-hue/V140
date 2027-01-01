// ============================================================
// retry-pending-emails — Function Netlify planifiée (toutes les heures).
// Reprend les pré-réservations dont l'email est resté en "pending"
// (Brevo indisponible au moment de la demande) et retente l'envoi.
// Variables requises : BREVO_API_KEY (même que pre-reserve),
//   NETLIFY_BLOBS_SITE_ID + NETLIFY_BLOBS_TOKEN (fix MissingBlobsEnvironmentError)
// ============================================================

import { getStore } from '@netlify/blobs';
import { buildBookingMessage } from '../../src/lib/bookingMessage';

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const RECIPIENT = process.env.BOOKING_EMAIL_TO || 'johannbillard97230@gmail.com';
const STORE_NAME = 'pre-reservations';
const MAX_PER_RUN = 10;

export const config = { schedule: '@hourly' };

// Fix MissingBlobsEnvironmentError : identifiants explicites si le contexte
// Blobs n'est pas injecté par le runtime.
function getPreReservationsStore() {
  const siteID = process.env.NETLIFY_BLOBS_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;
  if (siteID && token) {
    return getStore({ name: STORE_NAME, siteID, token });
  }
  return getStore(STORE_NAME);
}

async function sendBrevo(message: string, subject: string) {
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
  if (!response.ok) return { accepted: false, error: `Brevo HTTP ${response.status}` };
  const result: any = await response.json().catch(() => ({}));
  return { accepted: true, messageId: result.messageId };
}

export const handler = async () => {
  const store = getPreReservationsStore();
  const { blobs } = await store.list();
  let resent = 0, failed = 0;

  for (const blob of blobs.slice(0, MAX_PER_RUN)) {
    const record: any = await store.get(blob.key, { type: 'json' }).catch(() => null);
    if (!record || record.email?.status !== 'pending') continue;

    const data = record.data;
    const message = buildBookingMessage({ ...data, prepId: record.id });
    const subject = `Pré-réservation Free Day Parking Beauvais — ${data.firstName} ${data.lastName} (${data.startDate})`;
    const result = await sendBrevo(message, subject);

    record.email = result.accepted
      ? { status: 'accepted', messageId: result.messageId, sentAt: new Date().toISOString(), recoveredBy: 'retry-pending-emails' }
      : { status: 'pending', error: result.error, lastTryAt: new Date().toISOString() };
    await store.setJSON(blob.key, record);

    if (result.accepted) { resent++; console.info(`[FDP-RETRY] email récupéré pour ${record.id}`); }
    else { failed++; console.error(`[FDP-RETRY] échec persistant pour ${record.id} : ${result.error}`); }
  }

  console.info(`[FDP-RETRY] terminé : ${resent} renvoyé(s), ${failed} toujours en attente, ${blobs.length} dossier(s) au total`);
  return { statusCode: 200, body: JSON.stringify({ resent, failed }) };
};
