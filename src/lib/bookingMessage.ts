// ============================================================
// Free Day Parking Beauvais — Constructeur du message de pré-réservation
// Partagé entre : Success.tsx (WhatsApp) et la function
// netlify/functions/pre-reserve.ts (email Brevo).
// ⚠️ Toute modification ici affecte les DEUX canaux.
// ============================================================

export interface BookingData {
  prepId?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  startDate: string;
  endDate: string;
  days: number;
  startTime: string;
  endTime: string;
  returnFlightNumber: string;
  returnFlightDestination?: string;
  travelers: number;
  bags: number;
  licensePlate: string;
  carModel: string;
  billingAddress: string;
  billingPostalCode: string;
  billingCity: string;
  parkingType: string;
  price: number;
  newsletter: boolean;
  evCharging?: boolean;
}

// Texte brut EXACT du récapitulatif (identique pour WhatsApp et email).
export function buildBookingMessage(data: BookingData): string {
  const days = data.days;
  const basePrice = 7 + (days - 1) * 6;

  const lines = [
    'Nouvelle PRÉ-RÉSERVATION Free Day Parking Beauvais' +
      (data.prepId ? ' — Réf : ' + data.prepId : ''),
    '',
    'Statut : PRÉ-RÉSERVATION EN ATTENTE DE CONFIRMATION (paiement via lien Qonto après traitement)',
    '',
    '--- CLIENT ---',
    'Nom : ' + data.lastName,
    'Prénom : ' + data.firstName,
    'Email : ' + data.email,
    'Téléphone : ' + (data.phone || 'Non renseigné'),
    'Adresse de facturation : ' + data.billingAddress + ', ' + data.billingPostalCode + ' ' + data.billingCity,
    '',
    '--- DATES ---',
    'Dates : ' + data.startDate + ' - ' + data.endDate,
    'Durée : ' + days + ' jours',
    '',
    'Décollage à Beauvais : ' + data.startTime,
    'Atterrissage à Beauvais : ' + data.endTime,
    'Numéro de vol retour : ' + data.returnFlightNumber,
  ];

  // Destination du vol retour : uniquement si renseignée (jamais fabriquée).
  if (data.returnFlightDestination && data.returnFlightDestination.trim() !== '') {
    lines.push('Destination du vol retour : ' + data.returnFlightDestination.trim());
  }

  lines.push(
    'Voyageurs : ' + data.travelers,
    'Bagages en soute : ' + data.bags,
    '',
    'Newsletter : ' + (data.newsletter ? 'Oui (-2 jours offerts)' : 'Non'),
    'Recharge électrique avant votre retour de voyage : ' + (data.evCharging ? 'OUI (+18€)' : 'NON'),
    '',
    '--- DÉTAIL DU PRIX ---',
    'Parking (' + days + ' jours) : ' + basePrice + '€'
  );

  if (days < 7) {
    lines.push('Forfait Parking court séjour (1 à 6 jours) : 10€');
  } else {
    lines.push('Navette aller/retour : Gratuite');
    lines.push('1 jour offert : -6€');
  }

  if (data.newsletter) {
    lines.push('Newsletter (2 jours offerts) : -12€');
  }

  if (data.evCharging) {
    lines.push("Condition : le client doit laisser les clés de son véhicule et le câble de recharge d'origine.");
  }

  lines.push('');
  lines.push('PRIX TOTAL : ' + data.price + '€');

  return lines.join('\n');
}

export function buildWhatsAppUrl(data: BookingData): string {
  return 'https://wa.me/33689826515?text=' + encodeURIComponent(buildBookingMessage(data));
}

export function buildGenericWhatsAppUrl(): string {
  return 'https://wa.me/33689826515?text=' + encodeURIComponent(
    'Bonjour ! Je viens d\'envoyer une pré-réservation sur freedayparkingbeauvais.com et je souhaite transmettre mon récapitulatif.'
  );
}
