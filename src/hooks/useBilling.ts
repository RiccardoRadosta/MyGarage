import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import {
  ErrorCode,
  ExpoPurchaseError,
  ProductSubscription,
  Purchase,
  isUserCancelledError,
} from 'expo-iap';
import { useApp } from '../store/AppContext';
import { ApiError } from '../services/api/ApiClient';
import { billingApi } from '../services/api/api';
import { GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY } from '../types';
import { BillingSessionManager } from '../services/billing/billingSessionManager';
import {
  AvailablePurchasesResult,
  SubscriptionDetails,
  endBillingConnection,
  fetchAvailablePurchases,
  fetchSubscriptionDetails,
  initBillingConnection,
  openManageSubscriptions as openManageSubscriptionsService,
  requestSubscriptionPurchase,
  subscribePurchaseError,
  subscribePurchaseUpdated,
} from '../services/billing/billingService';

export interface BillingErrorState {
  code: string;
  message: string;
  isRetryable: boolean;
}

export type BillingSyncStatus =
  | 'IDLE'
  | 'SYNCING'
  | 'VERIFIED_PREMIUM'
  | 'EMPTY'
  | 'NO_MATCHING_SKU'
  | 'UNAVAILABLE'
  | 'ERROR'
  | 'PURCHASE_UNVERIFIED';

export interface PendingRetryData {
  token: string;
  sessionKey: string;
  userId: string;
}

function useBillingInternal() {
  const {
    user,
    plan,
    getActiveSessionKey,
    updatePlanFromVerification,
    refreshPlan,
  } = useApp();

  const [productDetails, setProductDetails] = useState<SubscriptionDetails | null>(null);
  const [isPriceLoading, setIsPriceLoading] = useState<boolean>(true);
  const [priceError, setPriceError] = useState<string | null>(null);

  const [isPurchasing, setIsPurchasing] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const [syncStatus, setSyncStatus] = useState<BillingSyncStatus>('IDLE');
  const [syncedSessionKey, setSyncedSessionKey] = useState<string | null>(null);
  const syncStatusRef = useRef<BillingSyncStatus>('IDLE');
  const syncedSessionKeyRef = useRef<string | null>(null);

  const [billingError, setBillingError] = useState<BillingErrorState | null>(null);
  const [hasPendingRetry, setHasPendingRetry] = useState<boolean>(false);

  // Token volatile in memoria per retry di verifiche fallite per motivi temporanei (rete, 502, 503).
  // Non viene MAI salvato in AsyncStorage o SecureStore.
  const pendingRetryRef = useRef<PendingRetryData | null>(null);

  // Token attualmente in fase di verifica HTTP per prevenire chiamate concorrenti duplicate.
  const inFlightTokensRef = useRef<Set<string>>(new Set());

  // Token verificati con esito definitivo (successo o 400/409) per evitare loop infiniti.
  const verifiedTokensRef = useRef<Set<string>>(new Set());

  // Gestore della correlazione sicura tra sessione di checkout ed eventi dello store.
  const sessionManagerRef = useRef<BillingSessionManager>(new BillingSessionManager());

  // Guardia atomica per prevenire verifiche concorrenti simultanee.
  const isVerifyingRef = useRef<boolean>(false);

  // Riferimento sincronizzato al piano corrente per prevenire letture stantìe attraverso confini asincroni.
  const planRef = useRef(plan);
  useEffect(() => {
    planRef.current = plan;
  }, [plan]);

  // Guardia atomica sincrona per impedire esecuzioni simultanee di syncActivePurchasesSilently.
  const isSyncingRef = useRef<boolean>(false);

  // Contatore monotono per tracciare l'identificativo dell'esecuzione di sincronizzazione attiva
  // ed evitare che il blocco finally di una richiesta precedente rilasci il lock di una sessione successiva.
  const syncExecutionIdRef = useRef<number>(0);

  // Riferimento al timer one-shot per il controllo di rinnovo programmato su expiresAt.
  const scheduledRenewalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Timer e contatore per retry con backoff progressivo in foreground su errori transitori della sync iniziale.
  const INITIAL_SYNC_RETRY_DELAYS_MS = [2000, 5000, 15000, 30000, 60000] as const;
  const syncRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncRetryCountRef = useRef<number>(0);

  const clearScheduledRenewalTimer = useCallback(() => {
    if (scheduledRenewalTimerRef.current !== null) {
      clearTimeout(scheduledRenewalTimerRef.current);
      scheduledRenewalTimerRef.current = null;
    }
  }, []);

  const clearSyncRetryTimer = useCallback(() => {
    if (syncRetryTimerRef.current !== null) {
      clearTimeout(syncRetryTimerRef.current);
      syncRetryTimerRef.current = null;
    }
  }, []);

  const commitSyncState = useCallback(
    (status: BillingSyncStatus, sessionSnapshot: string, executionId: number) => {
      if (
        getActiveSessionKey() === sessionSnapshot &&
        syncExecutionIdRef.current === executionId
      ) {
        syncStatusRef.current = status;
        syncedSessionKeyRef.current = sessionSnapshot;
        setSyncStatus(status);
        setSyncedSessionKey(sessionSnapshot);
        if (status === 'EMPTY' || status === 'NO_MATCHING_SKU' || status === 'VERIFIED_PREMIUM') {
          syncRetryCountRef.current = 0;
          clearSyncRetryTimer();
        }
      }
    },
    [clearSyncRetryTimer, getActiveSessionKey],
  );

  // Monitoraggio del cambio sessione per invalidare immediatamente lo stato volatile (logout/cambio utente).
  const currentSessionKey = getActiveSessionKey();
  const lastKnownSessionKeyRef = useRef<string | null>(currentSessionKey);

  useEffect(() => {
    if (lastKnownSessionKeyRef.current !== currentSessionKey) {
      lastKnownSessionKeyRef.current = currentSessionKey;
      syncExecutionIdRef.current += 1;
      sessionManagerRef.current.onSessionChange(currentSessionKey);
      clearScheduledRenewalTimer();
      clearSyncRetryTimer();
      syncRetryCountRef.current = 0;
      pendingRetryRef.current = null;
      setHasPendingRetry(false);
      inFlightTokensRef.current.clear();
      verifiedTokensRef.current.clear();
      setIsPurchasing(false);
      setIsVerifying(false);
      isVerifyingRef.current = false;
      isSyncingRef.current = false;
      setIsSyncing(false);
      syncStatusRef.current = 'IDLE';
      syncedSessionKeyRef.current = null;
      setSyncStatus('IDLE');
      setSyncedSessionKey(null);
      setIsRestoring(false);
      setBillingError(null);
    }
  }, [clearScheduledRenewalTimer, clearSyncRetryTimer, currentSessionKey]);

  /**
   * Recupera i dettagli dell'abbonamento e il prezzo aggiornato da Google Play.
   */
  const loadProductDetails = useCallback(async () => {
    setIsPriceLoading(true);
    setPriceError(null);
    try {
      const details = await fetchSubscriptionDetails();
      if (!details || !details.isPriceAvailable) {
        setProductDetails(null);
        setPriceError('Prezzo dell\'abbonamento non disponibile al momento da Google Play.');
      } else {
        setProductDetails(details);
        setPriceError(null);
      }
    } catch (err) {
      console.warn('[useBilling] Errore caricamento dettagli abbonamento:', err);
      setProductDetails(null);
      setPriceError('Impossibile reperire il prezzo da Google Play.');
    } finally {
      setIsPriceLoading(false);
    }
  }, []);

  /**
   * Invia il purchaseToken al backend Spring Boot per la verifica crittografica e l'attivazione.
   * Include la protezione a due fasi della sessione (prima e dopo la chiamata HTTP).
   *
   * NOTA CRITICA: NON viene MAI chiamato finishTransaction() su Android.
   * L'acknowledge è di esclusiva responsabilità del backend Spring Boot.
   */
  const verifyPurchaseToken = useCallback(
    async (
      token: string,
      sessionKeySnapshot: string,
      silent: boolean = false,
    ): Promise<boolean> => {
      const trimmedToken = token?.trim();
      if (!trimmedToken) {
        if (!silent) {
          console.warn('[useBilling] verifyPurchaseToken chiamato con token vuoto, ignorato.');
        }
        return false;
      }

      // Prevenzione verifiche concorrenti sullo stesso token
      if (inFlightTokensRef.current.has(trimmedToken)) {
        return false;
      }

      // 1. Verifica sessione PRIMA della chiamata HTTP
      const activeSessionBefore = getActiveSessionKey();
      if (!activeSessionBefore || activeSessionBefore !== sessionKeySnapshot) {
        console.warn('[useBilling] Verifica acquisto annullata: la sessione è cambiata prima della chiamata HTTP.', {
          active: activeSessionBefore,
          snapshot: sessionKeySnapshot,
        });
        if (!silent) {
          setIsVerifying(false);
          isVerifyingRef.current = false;
        }
        return false;
      }

      inFlightTokensRef.current.add(trimmedToken);
      if (!silent) {
        setIsVerifying(true);
      }
      isVerifyingRef.current = true;

      try {
        const verifiedPlan = await billingApi.verifyGooglePurchase({
          purchaseToken: trimmedToken,
        });

        // 2. Verifica sessione DOPO la ricezione della risposta HTTP
        const activeSessionAfter = getActiveSessionKey();
        if (!activeSessionAfter || activeSessionAfter !== sessionKeySnapshot) {
          console.warn('[useBilling] Verifica acquisto scartata: la sessione è cambiata durante la chiamata HTTP.', {
            active: activeSessionAfter,
            snapshot: sessionKeySnapshot,
          });
          inFlightTokensRef.current.delete(trimmedToken);
          return false;
        }

        // 3. Aggiorna il piano nell'AppContext
        const applied = updatePlanFromVerification(verifiedPlan, sessionKeySnapshot);
        if (applied) {
          inFlightTokensRef.current.delete(trimmedToken);
          verifiedTokensRef.current.add(trimmedToken);
          sessionManagerRef.current.completeCheckout();
          pendingRetryRef.current = null;
          setHasPendingRetry(false);
          setBillingError(null);
          if (getActiveSessionKey() === sessionKeySnapshot) {
            syncStatusRef.current = 'VERIFIED_PREMIUM';
            syncedSessionKeyRef.current = sessionKeySnapshot;
            setSyncStatus('VERIFIED_PREMIUM');
            setSyncedSessionKey(sessionKeySnapshot);
          }
          return true;
        }
        inFlightTokensRef.current.delete(trimmedToken);
        return false;
      } catch (error) {
        inFlightTokensRef.current.delete(trimmedToken);

        // Verifica sessione: se l'utente ha fatto logout durante la richiesta, ignora l'errore
        const activeSessionAfterError = getActiveSessionKey();
        if (!activeSessionAfterError || activeSessionAfterError !== sessionKeySnapshot) {
          console.warn('[useBilling] Errore verifica ignorato: sessione non più attiva.', error);
          return false;
        }

        if (silent) {
          console.warn('[useBilling] Sincronizzazione automatica silenziosa non riuscita:', error);
          if (error instanceof ApiError && (error.status === 409 || error.status === 400)) {
            verifiedTokensRef.current.add(trimmedToken);
          }
          return false;
        }

        if (error instanceof ApiError) {
          if (error.status === 409) {
            // Token già associato a un altro account MyGarage (errore definitivo)
            verifiedTokensRef.current.add(trimmedToken);
            sessionManagerRef.current.completeCheckout();
            pendingRetryRef.current = null;
            setHasPendingRetry(false);
            setBillingError({
              code: 'ALREADY_USED',
              message: 'Questo acquisto risulta già associato a un altro account MyGarage.',
              isRetryable: false,
            });
            return false;
          }

          if (error.status === 400) {
            // Token non valido o non riconosciuto da Google Play (errore definitivo)
            verifiedTokensRef.current.add(trimmedToken);
            sessionManagerRef.current.completeCheckout();
            pendingRetryRef.current = null;
            setHasPendingRetry(false);
            setBillingError({
              code: 'INVALID_PURCHASE',
              message: 'Acquisto non valido o non riconosciuto.',
              isRetryable: false,
            });
            return false;
          }
        }

        // Errore 500, 502, 503, timeout o errore di rete:
        // L'acquisto è stato addebitato su Google Play ma la verifica backend è fallita temporaneamente.
        // NON aggiungiamo il token a verifiedTokensRef: così se Google Play re-invia l'evento
        // o la rete torna, il token rimane eleggibile per nuova elaborazione.
        pendingRetryRef.current = {
          token: trimmedToken,
          sessionKey: sessionKeySnapshot,
          userId: user?.id || '',
        };
        setHasPendingRetry(true);
        setBillingError({
          code: 'VERIFICATION_PENDING',
          message:
            'Acquisto completato su Google Play! Verifica in corso... Se il piano non si aggiorna, premi Riprova verifica.',
          isRetryable: true,
        });
        return false;
      } finally {
        inFlightTokensRef.current.delete(trimmedToken);
        if (!silent) {
          setIsVerifying(false);
        }
        isVerifyingRef.current = false;
      }
    },
    [getActiveSessionKey, updatePlanFromVerification, user?.id],
  );

  /**
   * Registra i listener di expo-iap per gli eventi del ciclo di vita degli acquisti.
   */
  useEffect(() => {
    void initBillingConnection().then((connected) => {
      if (connected) {
        void loadProductDetails();
      } else {
        setIsPriceLoading(false);
        setPriceError('Google Play Billing non disponibile sul dispositivo.');
      }
    });

    const unsubscribeUpdated = subscribePurchaseUpdated((purchase: Purchase) => {
      setIsPurchasing(false);

      const token = purchase.purchaseToken;
      if (!token || !token.trim()) {
        console.warn('[useBilling] Ricevuto evento purchaseUpdated senza purchaseToken valido, ignorato.');
        return;
      }

      const trimmedToken = token.trim();

      // Se il token è già stato verificato con esito definitivo (successo o 400/409), ignora
      if (verifiedTokensRef.current.has(trimmedToken)) {
        return;
      }

      // Se il token è attualmente in verifica HTTP, ignora l'evento concorrente
      if (inFlightTokensRef.current.has(trimmedToken)) {
        return;
      }

      const currentActiveSession = getActiveSessionKey();

      // Validazione rigorosa: il checkout deve appartenere alla sessione che lo ha originato.
      // NESSUN fallback su currentActiveSession! Strategia fail-closed.
      const validation = sessionManagerRef.current.validatePurchaseEvent(
        purchase,
        currentActiveSession,
      );

      if (!validation.valid || !validation.sessionKey) {
        console.warn('[useBilling] Acquisto scartato da validazione checkout/sessione:', validation.reason);
        return;
      }

      void verifyPurchaseToken(trimmedToken, validation.sessionKey);
    });

    const unsubscribeError = subscribePurchaseError((error: ExpoPurchaseError) => {
      setIsPurchasing(false);
      sessionManagerRef.current.invalidateCheckout();

      if (isUserCancelledError(error) || error.code === ErrorCode.UserCancelled) {
        // Annullamento volontario dell'utente: nessun messaggio di errore invasivo
        return;
      }

      console.warn('[useBilling] Errore da Google Play Billing:', error);
      setBillingError({
        code: error.code || 'PURCHASE_FAILED',
        message: error.message || 'Si è verificato un errore durante la procedura di acquisto.',
        isRetryable: false,
      });
    });

    return () => {
      clearSyncRetryTimer();
      unsubscribeUpdated();
      unsubscribeError();
      void endBillingConnection();
    };
  }, [clearSyncRetryTimer, getActiveSessionKey, loadProductDetails, verifyPurchaseToken]);

  /**
   * Avvia l'acquisto dell'abbonamento mensile.
   */
  const buySubscription = useCallback(async (): Promise<boolean> => {
    if (isPurchasing || isVerifying || isVerifyingRef.current) {
      return false;
    }

    if (!user) {
      setBillingError({
        code: 'NOT_AUTHENTICATED',
        message: 'Devi accedere prima di acquistare un abbonamento.',
        isRetryable: false,
      });
      return false;
    }

    const sessionKey = getActiveSessionKey();
    if (!sessionKey) {
      setBillingError({
        code: 'NO_ACTIVE_SESSION',
        message: 'Nessuna sessione utente attiva.',
        isRetryable: false,
      });
      return false;
    }

    const obfuscatedAccountId = plan?.obfuscatedAccountId?.trim();
    if (!obfuscatedAccountId) {
      setBillingError({
        code: 'BILLING_ACCOUNT_NOT_INITIALIZED',
        message:
          'Impossibile procedere: profilo di fatturazione non inizializzato. Riprova tra qualche istante.',
        isRetryable: false,
      });
      return false;
    }

    if (!productDetails || !productDetails.isPriceAvailable) {
      setBillingError({
        code: 'PRICE_NOT_AVAILABLE',
        message: 'Il prezzo dell\'abbonamento non è al momento disponibile da Google Play.',
        isRetryable: false,
      });
      return false;
    }

    setBillingError(null);
    setIsPurchasing(true);

    try {
      // Registra il checkout associato alla sessione e all'obfuscatedAccountId
      sessionManagerRef.current.startCheckout(sessionKey, user.id, obfuscatedAccountId);

      await requestSubscriptionPurchase({
        obfuscatedAccountId,
        offerToken: productDetails.offerToken,
      });
      return true;
    } catch (err: any) {
      setIsPurchasing(false);
      sessionManagerRef.current.invalidateCheckout(sessionKey);
      console.warn('[useBilling] requestSubscriptionPurchase fallita:', err);
      setBillingError({
        code: 'REQUEST_FAILED',
        message: err?.message || 'Impossibile avviare la procedura di acquisto.',
        isRetryable: false,
      });
      return false;
    }
  }, [getActiveSessionKey, isPurchasing, isVerifying, plan?.obfuscatedAccountId, productDetails, user]);

  /**
   * Esegue il retry manuale in-memory di una verifica fallita temporaneamente.
   */
  const retryVerification = useCallback(async (): Promise<boolean> => {
    if (isVerifying || isVerifyingRef.current) {
      return false;
    }

    const retryData = pendingRetryRef.current;
    if (!retryData) {
      return false;
    }

    // Se il token è già in fase di verifica in volo, evita chiamate concorrenti
    if (inFlightTokensRef.current.has(retryData.token)) {
      return false;
    }

    const activeSessionKey = getActiveSessionKey();
    if (!activeSessionKey || activeSessionKey !== retryData.sessionKey) {
      console.warn('[useBilling] retryVerification rifiutato: la sessione è scaduta o cambiata.');
      pendingRetryRef.current = null;
      setHasPendingRetry(false);
      setBillingError({
        code: 'SESSION_EXPIRED',
        message: 'Sessione scaduta. Impossibile riprovare la verifica.',
        isRetryable: false,
      });
      return false;
    }

    return verifyPurchaseToken(retryData.token, retryData.sessionKey);
  }, [getActiveSessionKey, isVerifying, verifyPurchaseToken]);

  /**
   * Ripristina gli acquisti attivi da Google Play.
   * Non sovrascrive mai grant permanenti (DEVELOPER / TESTER).
   */
  const restorePurchases = useCallback(async (): Promise<boolean> => {
    if (isRestoring || isPurchasing || isVerifying || isVerifyingRef.current) {
      return false;
    }

    if (!user) {
      setBillingError({
        code: 'NOT_AUTHENTICATED',
        message: 'Devi accedere prima di ripristinare gli acquisti.',
        isRetryable: false,
      });
      return false;
    }

    // Protezione grant permanente: non declassare mai DEVELOPER / TESTER
    if (plan?.isPermanent || plan?.origin === 'GRANT') {
      setBillingError({
        code: 'ALREADY_PERMANENT',
        message: 'Il tuo account dispone già di un piano illimitato permanente. Nessun ripristino necessario.',
        isRetryable: false,
      });
      return true;
    }

    const sessionKey = getActiveSessionKey();
    if (!sessionKey) {
      setBillingError({
        code: 'NO_ACTIVE_SESSION',
        message: 'Nessuna sessione utente attiva.',
        isRetryable: false,
      });
      return false;
    }

    setIsRestoring(true);
    setBillingError(null);

    try {
      const result = await fetchAvailablePurchases();

      if (result.status === 'UNAVAILABLE' || result.status === 'ERROR') {
        setBillingError({
          code: 'BILLING_UNAVAILABLE',
          message: 'Google Play Store non è al momento raggiungibile o disponibile. Riprova più tardi.',
          isRetryable: true,
        });
        return false;
      }

      if (result.status === 'EMPTY') {
        setBillingError({
          code: 'NO_PURCHASE_FOUND',
          message: 'Nessun abbonamento attivo trovato su questo account Google Play.',
          isRetryable: false,
        });
        return false;
      }

      const purchases = result.purchases;
      // Ordina in modo deterministico per data transazione decrescente (il più recente per primo)
      const matchingPurchases = purchases
        .filter(
          (p) =>
            p.productId === GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY &&
            p.purchaseToken &&
            p.purchaseToken.trim().length > 0,
        )
        .sort((a, b) => (b.transactionDate || 0) - (a.transactionDate || 0));

      const matching = matchingPurchases.length > 0 ? matchingPurchases[0] : null;

      if (!matching || !matching.purchaseToken) {
        setBillingError({
          code: 'NO_PURCHASE_FOUND',
          message: 'Nessun abbonamento attivo trovato su questo account Google Play.',
          isRetryable: false,
        });
        return false;
      }

      return await verifyPurchaseToken(matching.purchaseToken.trim(), sessionKey);
    } catch (err: any) {
      console.warn('[useBilling] restorePurchases fallita:', err);
      setBillingError({
        code: 'RESTORE_FAILED',
        message: err?.message || 'Impossibile ripristinare gli acquisti da Google Play.',
        isRetryable: false,
      });
      return false;
    } finally {
      setIsRestoring(false);
    }
  }, [
    getActiveSessionKey,
    isPurchasing,
    isRestoring,
    isVerifying,
    plan?.isPermanent,
    plan?.origin,
    user,
    verifyPurchaseToken,
  ]);

  /**
   * Sincronizza in modo automatico e silenzioso gli abbonamenti Google Play attivi.
   * - Nessun dialog o banner di errore mostrato all'utente in caso di fallimento o assenza di acquisti.
   * - Nessun blocco dell'interfaccia (isVerifying non viene alterato per non mostrare spinner invasivi).
   * - Bypass completo per grant permanenti (DEVELOPER / TESTER / COLLABORATOR).
   * - Permette la re-verifica dello stesso purchaseToken se il piano locale è Free o scaduto,
   *   consentendo il recupero immediato dei rinnovi periodici gestiti da Google Play.
   */
  const syncActivePurchasesSilently = useCallback(async (): Promise<boolean> => {
    // 1. Nessun utente autenticato
    if (!user) {
      return false;
    }

    // 2. Protezione grant permanente: mai declassare o sovrascrivere DEVELOPER / TESTER / COLLABORATOR
    const isPermanentGrant = Boolean(
      plan?.isPermanent || plan?.origin === 'GRANT' || plan?.grantType != null,
    );
    if (isPermanentGrant) {
      return false;
    }

    // 3. Protezione sincrona immediata contro esecuzioni simultanee o verifiche attive in corso
    if (isSyncingRef.current || isPurchasing || isVerifying || isVerifyingRef.current) {
      return false;
    }

    const sessionKey = getActiveSessionKey();
    if (!sessionKey) {
      return false;
    }

    clearSyncRetryTimer();

    // 4. Stato del piano attuale prima della chiamata di rete
    const isPlanActiveBefore = Boolean(plan?.isPremium && plan?.subscriptionStatus === 'ACTIVE');

    const isAlreadyConfirmedFreeForSession =
      syncedSessionKeyRef.current === sessionKey &&
      (syncStatusRef.current === 'EMPTY' || syncStatusRef.current === 'NO_MATCHING_SKU');

    const scheduleInitialSyncRetry = (targetSessionKey: string, targetExecutionId: number) => {
      if (isAlreadyConfirmedFreeForSession) {
        return;
      }
      if (AppState.currentState !== 'active') {
        return;
      }
      if (syncRetryCountRef.current >= INITIAL_SYNC_RETRY_DELAYS_MS.length) {
        return;
      }
      if (
        getActiveSessionKey() !== targetSessionKey ||
        syncExecutionIdRef.current !== targetExecutionId
      ) {
        return;
      }
      const delayMs = INITIAL_SYNC_RETRY_DELAYS_MS[syncRetryCountRef.current];
      syncRetryCountRef.current += 1;

      clearSyncRetryTimer();
      syncRetryTimerRef.current = setTimeout(() => {
        syncRetryTimerRef.current = null;
        if (AppState.currentState !== 'active') {
          return;
        }
        if (
          getActiveSessionKey() !== targetSessionKey ||
          syncExecutionIdRef.current !== targetExecutionId
        ) {
          return;
        }
        const latestPlan = planRef.current;
        if (
          latestPlan?.isPermanent ||
          latestPlan?.origin === 'GRANT' ||
          latestPlan?.grantType != null
        ) {
          return;
        }
        void syncActivePurchasesSilentlyRef.current();
      }, delayMs);
    };

    isSyncingRef.current = true;
    setIsSyncing(true);
    // Solo la prima sincronizzazione della sessione (o una sync non ancora confermata Free)
    // imposta SYNCING bloccando gli annunci. Una ri-verifica silenziosa in background
    // su sessione già confermata Free mantiene temporaneamente lo stato precedente fino all'esito.
    if (!isAlreadyConfirmedFreeForSession) {
      syncStatusRef.current = 'SYNCING';
      setSyncStatus('SYNCING');
    }
    const executionId = ++syncExecutionIdRef.current;
    try {
      const result = await fetchAvailablePurchases();

      // Controllo isolamento sessione: se durante la chiamata asincrona allo store la sessione è cambiata, esci
      if (getActiveSessionKey() !== sessionKey || syncExecutionIdRef.current !== executionId) {
        return false;
      }

      // 1. Errori tecnici o store non raggiungibile: non provocare mai downgrade
      if (result.status === 'UNAVAILABLE') {
        commitSyncState('UNAVAILABLE', sessionKey, executionId);
        scheduleInitialSyncRetry(sessionKey, executionId);
        return false;
      }
      if (result.status === 'ERROR') {
        commitSyncState('ERROR', sessionKey, executionId);
        scheduleInitialSyncRetry(sessionKey, executionId);
        return false;
      }

      // Ricalcolo aggiornato dello stato e della scadenza del piano dopo l'attesa asincrona dello store
      const currentPlan = planRef.current ?? plan;
      const currentExpiresAt = currentPlan?.expiresAt;
      const isCurrentlyExpired = currentExpiresAt
        ? new Date(currentExpiresAt).getTime() <= Date.now()
        : false;
      const isCurrentlyActive = Boolean(
        currentPlan?.isPremium && currentPlan?.subscriptionStatus === 'ACTIVE',
      );

      // 2. Google Play ha risposto con successo confermando ZERO acquisti attivi:
      if (result.status === 'EMPTY') {
        // Step 2.1: Se expiresAt non è ancora superato (es. rinnovo cancellato ma periodo pagato in corso), mantieni il piano
        if (!isCurrentlyExpired) {
          commitSyncState('EMPTY', sessionKey, executionId);
          return false;
        }

        // Step 2.2: Se expiresAt è superato, effettua verifica backend consentendo il downgrade
        // solo se appartiene alla sessione e non è superata da verifiche più recenti
        try {
          await refreshPlan({ allowDowngrade: true });
          commitSyncState('EMPTY', sessionKey, executionId);
        } catch (refreshErr) {
          // Step 2.3: Se il backend restituisce errore, mantieni temporaneamente il piano e riprova al prossimo evento
          console.warn('[useBilling] syncActivePurchasesSilently: errore verifica backend su store vuoto:', refreshErr);
          commitSyncState('ERROR', sessionKey, executionId);
        }
        return false;
      }

      // 3. result.status === 'SUCCESS': elaborazione acquisti presenti
      const purchases = result.purchases;
      const matchingPurchases = purchases
        .filter(
          (p) =>
            p.productId === GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY &&
            p.purchaseToken &&
            p.purchaseToken.trim().length > 0,
        )
        .sort((a, b) => (b.transactionDate || 0) - (a.transactionDate || 0));

      const matching = matchingPurchases.length > 0 ? matchingPurchases[0] : null;
      if (!matching || !matching.purchaseToken) {
        // Nessun acquisto per lo specifico SKU di MyGarage Premium
        if (isCurrentlyExpired) {
          try {
            await refreshPlan({ allowDowngrade: true });
            commitSyncState('NO_MATCHING_SKU', sessionKey, executionId);
          } catch (refreshErr) {
            console.warn('[useBilling] syncActivePurchasesSilently: errore verifica backend su SKU non trovato:', refreshErr);
            commitSyncState('ERROR', sessionKey, executionId);
          }
        } else {
          commitSyncState('NO_MATCHING_SKU', sessionKey, executionId);
        }
        return false;
      }

      const trimmedToken = matching.purchaseToken.trim();

      // Prevenzione verifiche duplicate: se il piano locale è già Premium ATTIVO, non scaduto
      // E questo specifico token è già stato verificato con successo, non risollecitiamo il backend.
      if (isCurrentlyActive && !isCurrentlyExpired && verifiedTokensRef.current.has(trimmedToken)) {
        commitSyncState('VERIFIED_PREMIUM', sessionKey, executionId);
        return false;
      }

      // Se il piano locale è Free, scaduto o non attivo, rimuoviamo il token dalla cache di verifica
      // per consentire al rinnovo di Google Play (che mantiene lo stesso purchaseToken) di essere rivalidato.
      if (!isCurrentlyActive || isCurrentlyExpired) {
        verifiedTokensRef.current.delete(trimmedToken);
      }

      if (inFlightTokensRef.current.has(trimmedToken)) {
        return false;
      }

      const verified = await verifyPurchaseToken(trimmedToken, sessionKey, true);
      if (verified) {
        commitSyncState('VERIFIED_PREMIUM', sessionKey, executionId);
      } else {
        commitSyncState('PURCHASE_UNVERIFIED', sessionKey, executionId);
      }
      return verified;
    } catch (err) {
      console.warn('[useBilling] syncActivePurchasesSilently: errore durante la sincronizzazione automatica:', err);
      commitSyncState('ERROR', sessionKey, executionId);
      scheduleInitialSyncRetry(sessionKey, executionId);
      return false;
    } finally {
      // Rilascia il lock SOLO SE questa esecuzione è ancora quella corrente e non è stata invalidata da un cambio sessione
      if (syncExecutionIdRef.current === executionId) {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    }
  }, [
    clearSyncRetryTimer,
    commitSyncState,
    getActiveSessionKey,
    isPurchasing,
    isVerifying,
    plan?.expiresAt,
    plan?.grantType,
    plan?.isPermanent,
    plan?.isPremium,
    plan?.origin,
    plan?.subscriptionStatus,
    refreshPlan,
    user,
    verifyPurchaseToken,
  ]);

  // Riferimento aggiornato per invocare syncActivePurchasesSilently senza creare dipendenze cicliche negli effetti
  const syncActivePurchasesSilentlyRef = useRef(syncActivePurchasesSilently);
  useEffect(() => {
    syncActivePurchasesSilentlyRef.current = syncActivePurchasesSilently;
  }, [syncActivePurchasesSilently]);

  // Trigger automatico 1 & 2: All'avvio dell'app (session restore) o dopo un login completato
  useEffect(() => {
    if (user && currentSessionKey) {
      void syncActivePurchasesSilentlyRef.current();
    }
  }, [user?.id, currentSessionKey]);

  // Trigger automatico 3: Quando l'app torna in primo piano (AppState -> active)
  useEffect(() => {
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (nextAppState !== 'active') {
        clearSyncRetryTimer();
        return;
      }

      const activeSessionKey = getActiveSessionKey();
      if (user && activeSessionKey) {
        const isDefinitiveForSession =
          syncedSessionKeyRef.current === activeSessionKey &&
          (syncStatusRef.current === 'EMPTY' ||
            syncStatusRef.current === 'NO_MATCHING_SKU' ||
            syncStatusRef.current === 'VERIFIED_PREMIUM');

        if (!isDefinitiveForSession) {
          clearSyncRetryTimer();
          syncRetryCountRef.current = 0;
        }
        void syncActivePurchasesSilentlyRef.current();
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      clearSyncRetryTimer();
      subscription.remove();
    };
  }, [clearSyncRetryTimer, getActiveSessionKey, user?.id]);

  // Trigger automatico 4: Timer one-shot programmato su plan.expiresAt.
  // Gestisce anche scadenze a lungo termine suddividendo il tempo in chunk compatibili con setTimeout (2^31 - 1 ms).
  const MAX_TIMEOUT_MS = 2147483647;

  useEffect(() => {
    clearScheduledRenewalTimer();

    // Guardie: sessione attiva, utente autenticato, piano Premium non permanente con data di scadenza
    if (!user || !currentSessionKey) return;
    if (!plan?.isPremium || plan.isPermanent || plan.origin === 'GRANT' || !plan.expiresAt) return;

    const expiresAtMs = new Date(plan.expiresAt).getTime();
    if (isNaN(expiresAtMs)) return;

    const sessionSnapshot = currentSessionKey;

    const scheduleNextChunk = () => {
      // Se nel frattempo la sessione è cambiata o scaduta, interrompi
      if (getActiveSessionKey() !== sessionSnapshot) return;

      const now = Date.now();
      // Target: orario di scadenza + 5 secondi di buffer per consentire l'elaborazione dello store
      const targetTime = expiresAtMs + 5000;
      const totalRemainingMs = targetTime - now;

      if (totalRemainingMs <= 0) {
        // Scadenza raggiunta o superata:
        // Verifica AppState prima di avviare operazioni di rete
        if (AppState.currentState !== 'active') {
          // Se scatta in background, non effettuare chiamate e demanda al successivo foreground
          return;
        }
        if (getActiveSessionKey() === sessionSnapshot) {
          void syncActivePurchasesSilentlyRef.current();
        }
        return;
      }

      // Se il tempo residuo supera MAX_TIMEOUT_MS, programma un intervallo parziale;
      // allo scattare, scheduleNextChunk calcolerà il tempo rimanente fino alla scadenza finale.
      const delay = Math.min(totalRemainingMs, MAX_TIMEOUT_MS);

      scheduledRenewalTimerRef.current = setTimeout(() => {
        scheduledRenewalTimerRef.current = null;
        scheduleNextChunk();
      }, delay);
    };

    scheduleNextChunk();

    return () => {
      clearScheduledRenewalTimer();
    };
  }, [
    clearScheduledRenewalTimer,
    currentSessionKey,
    getActiveSessionKey,
    plan?.expiresAt,
    plan?.isPermanent,
    plan?.isPremium,
    plan?.origin,
    user?.id,
  ]);

  /**
   * Apre la gestione degli abbonamenti su Google Play.
   */
  const openManageSubscriptions = useCallback(async () => {
    await openManageSubscriptionsService();
  }, []);

  /**
   * Resetta lo stato di errore.
   */
  const clearError = useCallback(() => {
    setBillingError(null);
  }, []);

  return {
    product: productDetails?.product || null,
    displayPrice: productDetails?.displayPrice || null,
    currency: productDetails?.currency || null,
    isPriceAvailable: Boolean(productDetails?.isPriceAvailable),
    isPriceLoading,
    priceError,
    isPurchasing,
    isVerifying,
    isRestoring,
    isSyncing,
    syncStatus,
    syncedSessionKey,
    hasPendingRetry,
    billingError,
    buySubscription,
    restorePurchases,
    syncActivePurchasesSilently,
    retryVerification,
    openManageSubscriptions,
    clearError,
    refreshProductPrice: loadProductDetails,
  };
}

export type BillingContextType = ReturnType<typeof useBillingInternal>;

const BillingContext = createContext<BillingContextType | undefined>(undefined);

export const BillingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const billing = useBillingInternal();
  return React.createElement(BillingContext.Provider, { value: billing }, children);
};

export function useBilling(): BillingContextType {
  const context = useContext(BillingContext);
  if (!context) {
    throw new Error('useBilling must be used within BillingProvider');
  }
  return context;
}
