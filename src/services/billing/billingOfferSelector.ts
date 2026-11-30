import type { SubscriptionOffer } from 'expo-iap';

/**
 * Seleziona in modo deterministico e sicuro l'offerta di abbonamento standard per MyGarage Premium.
 *
 * Regole conformi al modello commerciale MyGarage (un solo abbonamento mensile, nessuna promozione):
 * 1. Se esiste una sola offerta con offerTokenAndroid valido e non a rate, la seleziona.
 * 2. Se esistono più offerte, scarta offerte con:
 *    - installmentPlanDetailsAndroid (rate)
 *    - più fasi tariffarie (promozioni a scaglioni, sconti introduttivi)
 *    - fase con prezzo 0 (periodi di prova gratuita)
 *    - offerId specifico non corrispondente al basePlanIdAndroid (promozione/win-back)
 * 3. Se rimane esattamente un'offerta standard valida, la restituisce.
 * 4. Se 0 o più di 1 offerta soddisfa i requisiti, restituisce null (fail-closed: non indovina e non rischia prezzi errati).
 */
export function selectStandardSubscriptionOffer(
  offers: SubscriptionOffer[] | undefined | null,
): SubscriptionOffer | null {
  if (!offers || !Array.isArray(offers) || offers.length === 0) {
    return null;
  }

  // Se esiste una sola offerta, verifichiamo che sia valida, abbia il token e non sia a rate
  if (offers.length === 1) {
    const single = offers[0];
    if (
      single.offerTokenAndroid &&
      single.offerTokenAndroid.trim().length > 0 &&
      !single.installmentPlanDetailsAndroid
    ) {
      return single;
    }
    return null;
  }

  // Più offerte presenti: filtra per identificare in modo univoco l'offerta base standard
  const standardCandidates = offers.filter((offer) => {
    // Deve avere un offerTokenAndroid valido
    if (!offer.offerTokenAndroid || !offer.offerTokenAndroid.trim()) {
      return false;
    }

    // Non deve essere un piano a rate (Google Play Billing 7+)
    if (offer.installmentPlanDetailsAndroid) {
      return false;
    }

    // Se sono presenti i dettagli delle fasi tariffarie (pricingPhasesAndroid)
    const phases = offer.pricingPhasesAndroid?.pricingPhaseList;
    if (phases && Array.isArray(phases) && phases.length > 0) {
      // Un abbonamento mensile standard ha esattamente 1 fase ricorrente
      if (phases.length !== 1) {
        return false;
      }
      // Non deve essere una fase di prova gratuita (prezzo zero)
      if (phases[0].priceAmountMicros === '0') {
        return false;
      }
    }

    // In Google Play Console, le offerte promozionali hanno un offerId (id) diverso dal basePlanId.
    // L'offerta base standard ha id uguale al basePlanIdAndroid o vuoto/nullo.
    if (offer.id && offer.basePlanIdAndroid && offer.id !== offer.basePlanIdAndroid) {
      return false;
    }

    return true;
  });

  // Se viene individuata una e una sola offerta standard conforme
  if (standardCandidates.length === 1) {
    return standardCandidates[0];
  }

  // Se ci sono ambiguità (0 oppure > 1 candidate), adotta la strategia fail-closed
  console.warn(
    '[BillingOfferSelector] Impossibile determinare univocamente l\'offerta standard tra:',
    offers,
  );
  return null;
}
