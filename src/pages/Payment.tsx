// Paiement en ligne retiré du parcours (31/12/2026) : le site fonctionne
// désormais en PRÉ-RÉSERVATION sans paiement préalable.
// Cette page ne fait que rediriger vers l'accueil.
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export default function PaymentPage() {
  const navigate = useNavigate();
  useEffect(() => {
    navigate('/', { replace: true });
  }, [navigate]);
  return null;
}
