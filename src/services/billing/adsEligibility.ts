import type { UserPlan } from '../../types';
import type { BillingErrorState, BillingSyncStatus } from '../../hooks/useBilling';

export interface ShouldShowAdsInput {
  isAuthenticated: boolean;
  isInitializing: boolean;
  activeSessionKey: string | null;
  plan: UserPlan | null;
  isSyncing: boolean;
  isVerifying: boolean;
  isPurchasing: boolean;
  isRestoring: boolean;
  hasPendingRetry: boolean;
  billingError: BillingErrorState | null;
  syncStatus: BillingSyncStatus;
  syncedSessionKey: string | null;
}

/**
 * Valutazione pura e fail-closed per stabilire se mostrare annunci pubblicitari.
 * Restituisce true esclusivamente quando l'account è confermato FREE sia dal backend
 * sia dalla sincronizzazione Google Play della sessione corrente.
 */
export function evaluateShouldShowAds(input: ShouldShowAdsInput): boolean {
  if (!input.isAuthenticated || input.isInitializing) {
    return false;
  }

  if (!input.activeSessionKey) {
    return false;
  }

  const { plan } = input;
  if (!plan) {
    return false;
  }

  if (
    plan.tier !== 'FREE' ||
    plan.isPremium !== false ||
    plan.isPermanent !== false ||
    plan.origin === 'GRANT' ||
    plan.grantType != null
  ) {
    return false;
  }

  if (
    input.isVerifying ||
    input.isPurchasing ||
    input.isRestoring
  ) {
    return false;
  }

  if (
    input.hasPendingRetry ||
    input.billingError?.code === 'VERIFICATION_PENDING'
  ) {
    return false;
  }

  if (!input.syncedSessionKey || input.syncedSessionKey !== input.activeSessionKey) {
    return false;
  }

  const isConfirmedFreeStatus =
    input.syncStatus === 'EMPTY' || input.syncStatus === 'NO_MATCHING_SKU';

  // La prima sincronizzazione della sessione (syncStatus = IDLE/SYNCING o sessione non ancora sincronizzata)
  // blocca sempre gli annunci. Durante una ri-sincronizzazione silenziosa in background su una sessione
  // già confermata Free, isSyncing resta true senza smontare il banner finché non cambia l'esito.
  if (!isConfirmedFreeStatus) {
    return false;
  }

  return true;
}
