import { useApp } from '../store/AppContext';
import { useBilling } from './useBilling';
import { evaluateShouldShowAds } from '../services/billing/adsEligibility';

/**
 * Hook centralizzato per determinare in modo rigoroso (fail-closed)
 * se l'utente corrente può visualizzare annunci pubblicitari.
 */
export function useShouldShowAds(): boolean {
  const {
    isAuthenticated,
    isInitializing,
    getActiveSessionKey,
    plan,
  } = useApp();

  const {
    isSyncing,
    isVerifying,
    isPurchasing,
    isRestoring,
    hasPendingRetry,
    billingError,
    syncStatus,
    syncedSessionKey,
  } = useBilling();

  const activeSessionKey = getActiveSessionKey();

  return evaluateShouldShowAds({
    isAuthenticated,
    isInitializing,
    activeSessionKey,
    plan,
    isSyncing,
    isVerifying,
    isPurchasing,
    isRestoring,
    hasPendingRetry,
    billingError,
    syncStatus,
    syncedSessionKey,
  });
}
