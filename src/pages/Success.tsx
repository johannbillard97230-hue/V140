import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle, MessageCircle, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { buildWhatsAppUrl, buildGenericWhatsAppUrl, BookingData } from '@/lib/bookingMessage';

// Garde anti-rejeu : une seule tentative de redirection automatique par pré-réservation.
const WA_REDIRECT_FLAG = 'wa_auto_redirect_done';
// Anti-doublon email : le formulaire pose ce flag après un enregistrement serveur réussi.
const PRE_RESERVE_FLAG = 'pre_reserve_done';
const AUTO_REDIRECT_DELAY = 6;

export default function SuccessPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<BookingData | null>(null);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [countdown, setCountdown] = useState(AUTO_REDIRECT_DELAY);
  const [autoState, setAutoState] = useState<'pending' | 'fired' | 'disabled'>('pending');
  const whatsappUrlRef = useRef('');

  // 1) Chargement des données + sécurisation email.
  useEffect(() => {
    const stored = localStorage.getItem('bookingData');
    let url = '';
    if (stored) {
      try {
        const bookingData: BookingData = JSON.parse(stored);
        setData(bookingData);
        url = buildWhatsAppUrl(bookingData);
        console.info('[FDP-SUCCESS] pré-réservation chargée et URL WhatsApp générée');

        // Si le formulaire n'a pas confirmé l'enregistrement serveur (réseau coupé
        // au submit), on retente UNE fois — idempotence garantie par prepId.
        let reserveOk = '';
        try { reserveOk = sessionStorage.getItem(PRE_RESERVE_FLAG) || ''; } catch { /* ignore */ }
        if (bookingData.prepId && reserveOk !== bookingData.prepId) {
          try {
            fetch('/api/pre-reserve', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(bookingData),
            })
              .then((r) => { if (r.ok) { try { sessionStorage.setItem(PRE_RESERVE_FLAG, bookingData.prepId!); } catch { /* ignore */ } } })
              .catch((err) => console.error('[FDP-SUCCESS] réessaie enregistrement :', err));
          } catch (err) { console.error('[FDP-SUCCESS] réessaie enregistrement :', err); }
        }
      } catch (error) {
        console.error('[FDP-SUCCESS] données illisibles, URL générique utilisée', error);
        url = buildGenericWhatsAppUrl();
      }
    } else {
      url = buildGenericWhatsAppUrl();
    }
    whatsappUrlRef.current = url;
    setDataLoaded(true);
  }, []);

  // 2) Redirection automatique WhatsApp, une seule fois, historique préservé.
  useEffect(() => {
    let alreadyAttempted = false;
    try { alreadyAttempted = sessionStorage.getItem(WA_REDIRECT_FLAG) === '1'; } catch { /* on tente une fois */ }

    if (alreadyAttempted) {
      setAutoState('disabled');
      console.info('[FDP-SUCCESS] redirection auto déjà tentée — bouton de secours uniquement');
      return;
    }
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
      return () => clearTimeout(timer);
    }
    try { sessionStorage.setItem(WA_REDIRECT_FLAG, '1'); } catch { /* ignore */ }
    setAutoState('fired');
    console.info('[FDP-SUCCESS] tentative de redirection automatique WhatsApp');
    window.location.href = whatsappUrlRef.current || buildGenericWhatsAppUrl();
  }, [countdown]);

  // 3) Bouton de secours : interaction directe = contourne les bloqueurs.
  const handleOpenWhatsApp = () => {
    try { sessionStorage.setItem(WA_REDIRECT_FLAG, '1'); } catch { /* ignore */ }
    console.info('[FDP-SUCCESS] ouverture WhatsApp via bouton (geste utilisateur)');
    window.location.href = whatsappUrlRef.current || buildGenericWhatsAppUrl();
  };

  const handleGoHome = () => {
    try {
      localStorage.removeItem('bookingData');
      sessionStorage.removeItem(WA_REDIRECT_FLAG);
      sessionStorage.removeItem(PRE_RESERVE_FLAG);
    } catch { /* ignore */ }
    navigate('/');
  };

  // État sans données.
  if (dataLoaded && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-green-50 to-white p-4">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center max-w-lg w-full"
        >
          <div className="w-24 h-24 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-6">
            <CheckCircle className="w-14 h-14 text-green-600" />
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">Merci !</h1>
          <p className="text-lg text-gray-600 mb-6">
            Si vous venez d'envoyer une pré-réservation, nous l'avons bien reçue.
            Nous vous recontactons rapidement pour la confirmer.
          </p>
          <motion.button
            onClick={handleOpenWhatsApp}
            className="w-full bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white font-bold py-4 px-6 rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-3 text-lg"
          >
            <MessageCircle className="w-6 h-6" />
            M'envoyer vers WhatsApp
            <ArrowRight className="w-5 h-5" />
          </motion.button>
          <button
            onClick={handleGoHome}
            className="mt-4 text-gray-500 hover:text-gray-700 text-sm underline"
          >
            Retour à l'accueil
          </button>
        </motion.div>
      </div>
    );
  }

  if (!dataLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-gray-200 border-t-green-500 rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-600">Chargement...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-green-50 to-white p-4">
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="text-center max-w-lg w-full"
      >
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
          className="w-24 h-24 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-6"
        >
          <CheckCircle className="w-14 h-14 text-green-600" />
        </motion.div>

        <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">
          Pré-réservation envoyée !
        </h1>

        <p className="text-lg text-gray-600 mb-2">
          Nous avons bien reçu votre demande pour <strong className="text-green-600">{data.price} €</strong>.
        </p>
        <p className="text-base text-gray-500 mb-6">
          Elle n'est pas encore une réservation confirmée : nous vérifions la disponibilité
          et vous envoyons ensuite le lien de paiement. Réponse rapide garantie.
        </p>

        <div className="bg-white rounded-2xl shadow-lg p-6 mb-8 text-left">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Récapitulatif de votre demande</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">Client</span><span className="font-medium">{data.firstName} {data.lastName}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Dates</span><span className="font-medium">{data.startDate} - {data.endDate}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Durée</span><span className="font-medium">{data.days} jours</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Vol retour</span><span className="font-medium">{data.returnFlightNumber}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Voyageurs</span><span className="font-medium">{data.travelers}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Bagages en soute</span><span className="font-medium">{data.bags}</span></div>
          </div>
        </div>

        <p className="text-sm text-gray-500 mb-3">
          {autoState === 'pending'
            ? `Pour accélérer le traitement, vous pouvez aussi nous transmettre votre récapitulatif sur WhatsApp — ouverture automatique dans ${countdown} s…`
            : autoState === 'fired'
              ? "Si WhatsApp ne s'est pas ouvert, utilisez le bouton ci-dessous."
              : 'Vous pouvez nous transmettre votre récapitulatif sur WhatsApp :'}
        </p>

        <motion.button
          onClick={handleOpenWhatsApp}
          className="w-full bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white font-bold py-4 px-6 rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-3 text-lg"
        >
          <MessageCircle className="w-6 h-6" />
          Envoyer mon récapitulatif sur WhatsApp
          <ArrowRight className="w-5 h-5" />
        </motion.button>

        <p className="mt-3 text-xs text-gray-400">
          Une copie de votre demande nous est également parvenue par email — aucune action requise.
        </p>

        <button
          onClick={handleGoHome}
          className="mt-4 text-gray-500 hover:text-gray-700 text-sm underline"
        >
          Retour à l'accueil
        </button>
      </motion.div>
    </div>
  );
}
