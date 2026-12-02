import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import MobileAds, {
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  AdsConsentStatus,
  TestIds,
} from 'react-native-google-mobile-ads';

// ID ufficiale Google di test per banner Android.
// Sostituire in produzione esclusivamente con l'Ad Unit ID reale tramite EXPO_PUBLIC_ADMOB_BANNER_UNIT_ID.
export const ANDROID_TEST_BANNER_UNIT_ID = 'ca-app-pub-3940256099942544/9214589741';

export type AdsServiceState = {
  isInitialized: boolean;
  isInitializing: boolean;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
  consentStatus: AdsConsentStatus;
  error: string | null;
};

const INITIAL_STATE: AdsServiceState = {
  isInitialized: false,
  isInitializing: false,
  canRequestAds: false,
  privacyOptionsRequired: false,
  consentStatus: AdsConsentStatus.UNKNOWN,
  error: null,
};

let currentState: AdsServiceState = { ...INITIAL_STATE };
let prefetchPromise: Promise<AdsServiceState> | null = null;
let initializationPromise: Promise<AdsServiceState> | null = null;
let hasCompletedPrefetch = false;
const listeners = new Set<(state: AdsServiceState) => void>();

function updateState(partial: Partial<AdsServiceState>): AdsServiceState {
  currentState = { ...currentState, ...partial };
  listeners.forEach((listener) => listener(currentState));
  return currentState;
}

export function getAdsState(): AdsServiceState {
  return currentState;
}

export function subscribeAdsState(listener: (state: AdsServiceState) => void): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

export function useAdsServiceState(): AdsServiceState {
  const [state, setState] = useState<AdsServiceState>(currentState);

  useEffect(() => {
    return subscribeAdsState(setState);
  }, []);

  return state;
}

/**
 * Restituisce l'Ad Unit ID del banner.
 * In questa fase utilizza esclusivamente gli ID di test Google su Android.
 * Su iOS usa TestIds.ADAPTIVE_BANNER in attesa della configurazione App ID iOS reale.
 */
export function getBannerAdUnitId(): string {
  if (Platform.OS === 'android') {
    const envUnitId = process.env.EXPO_PUBLIC_ADMOB_BANNER_UNIT_ID?.trim();
    return envUnitId || ANDROID_TEST_BANNER_UNIT_ID;
  }
  return TestIds.ADAPTIVE_BANNER;
}

/**
 * Pre-riscalda silenziosamente UMP all'avvio dell'app (in parallelo a font e sessione).
 * - Esegue solo AdsConsent.requestInfoUpdate() senza mostrare alcun modulo visivo.
 * - Se canRequestAds === true e il consenso non è REQUIRED, inizializza subito MobileAds in background.
 * - Se il consenso è REQUIRED, si ferma senza mostrare il form (demandando a initializeAdsWithConsent
 *   soltanto se useShouldShowAds() conferma che l'utente è Free).
 * - Idempotente e protetta contro chiamate concorrenti (es. React Strict Mode).
 */
export async function prefetchAdsAtStartup(): Promise<AdsServiceState> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    return currentState;
  }

  if (currentState.isInitialized || hasCompletedPrefetch) {
    return currentState;
  }

  if (initializationPromise) {
    return initializationPromise;
  }

  if (prefetchPromise) {
    return prefetchPromise;
  }

  prefetchPromise = (async () => {
    try {
      const consentInfo = await AdsConsent.requestInfoUpdate();
      const canRequest = Boolean(consentInfo.canRequestAds);
      const privacyRequired =
        consentInfo.privacyOptionsRequirementStatus ===
        AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;

      updateState({
        canRequestAds: canRequest,
        privacyOptionsRequired: privacyRequired,
        consentStatus: consentInfo.status,
      });

      hasCompletedPrefetch = true;

      if (canRequest && consentInfo.status !== AdsConsentStatus.REQUIRED && !currentState.isInitialized) {
        await MobileAds().initialize();
        return updateState({
          isInitialized: true,
          error: null,
        });
      }

      return currentState;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Errore prefetch UMP/AdMob';
      console.warn('[adsService] Prefetch UMP/AdMob all\'avvio non riuscito:', message);
      // Strategia fail-closed senza bloccare eventuale tentativo successivo dopo login/focus
      return updateState({
        isInitialized: false,
        canRequestAds: false,
      });
    } finally {
      prefetchPromise = null;
    }
  })();

  return prefetchPromise;
}

/**
 * Esegue il flusso completo di consenso GDPR tramite User Messaging Platform (UMP)
 * e inizializza Google Mobile Ads SDK soltanto dopo il completamento del consenso
 * e se canRequestAds è true. Protetto contro chiamate concorrenti/duplicate.
 */
export async function initializeAdsWithConsent(): Promise<AdsServiceState> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    return currentState;
  }

  if (currentState.isInitialized && currentState.canRequestAds) {
    return currentState;
  }

  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = (async () => {
    updateState({ isInitializing: true, error: null });

    try {
      if (prefetchPromise) {
        await prefetchPromise;
        if (currentState.isInitialized && currentState.canRequestAds) {
          return updateState({
            isInitializing: false,
            error: null,
          });
        }
      }

      // 1. Aggiorna le informazioni sul consenso UMP se non ancora note
      if (!hasCompletedPrefetch || currentState.consentStatus === AdsConsentStatus.UNKNOWN) {
        await AdsConsent.requestInfoUpdate();
        hasCompletedPrefetch = true;
      }

      // 2. Mostra il modulo di consenso solo se necessario (evita di ripetere UMP se già risolto)
      const needsConsentCheck =
        !currentState.canRequestAds ||
        currentState.consentStatus === AdsConsentStatus.REQUIRED ||
        currentState.consentStatus === AdsConsentStatus.UNKNOWN;

      let canRequest = currentState.canRequestAds;

      if (needsConsentCheck) {
        const consentInfo = await AdsConsent.loadAndShowConsentFormIfRequired();

        canRequest = Boolean(consentInfo.canRequestAds);
        const privacyRequired =
          consentInfo.privacyOptionsRequirementStatus ===
          AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;

        updateState({
          canRequestAds: canRequest,
          privacyOptionsRequired: privacyRequired,
          consentStatus: consentInfo.status,
        });
      }

      // 3. Inizializza l'SDK AdMob SOLO dopo il completamento UMP e se consentito
      if (!canRequest) {
        return updateState({
          isInitialized: false,
          isInitializing: false,
          error: null,
        });
      }

      if (!currentState.isInitialized) {
        await MobileAds().initialize();
      }

      return updateState({
        isInitialized: true,
        isInitializing: false,
        error: null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Errore inizializzazione consenso o SDK AdMob';
      console.warn('[adsService] Inizializzazione UMP/AdMob non completata:', message);
      // Strategia fail-closed: in caso di errore UMP/SDK non presumere mai il consenso
      return updateState({
        isInitialized: false,
        isInitializing: false,
        canRequestAds: false,
        error: message,
      });
    } finally {
      initializationPromise = null;
    }
  })();

  return initializationPromise;
}

/**
 * Consente all'utente di rivedere/modificare successivamente le proprie preferenze GDPR UMP.
 */
export async function openAdPrivacyOptionsForm(): Promise<boolean> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    return false;
  }

  try {
    const consentInfo = await AdsConsent.showPrivacyOptionsForm();
    const canRequest = Boolean(consentInfo.canRequestAds);
    const privacyRequired =
      consentInfo.privacyOptionsRequirementStatus ===
      AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;

    updateState({
      canRequestAds: canRequest,
      privacyOptionsRequired: privacyRequired,
      consentStatus: consentInfo.status,
      error: null,
    });

    if (canRequest && !currentState.isInitialized) {
      await MobileAds().initialize();
      updateState({ isInitialized: true });
    }

    return true;
  } catch (error) {
    console.warn('[adsService] Errore apertura modulo preferenze privacy:', error);
    return false;
  }
}
