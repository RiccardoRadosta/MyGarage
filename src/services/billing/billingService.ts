import { Linking } from 'react-native';
import {
  ErrorCode,
  ExpoPurchaseError,
  ProductSubscription,
  Purchase,
  SubscriptionOffer,
  deepLinkToSubscriptions,
  endConnection,
  fetchProducts,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
} from 'expo-iap';
import { GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY } from '../../types';
import { selectStandardSubscriptionOffer } from './billingOfferSelector';

export const PLAY_STORE_PACKAGE_NAME = 'it.sailstudio.mygarage';
export const PLAY_STORE_SUBSCRIPTIONS_WEB_URL = `https://play.google.com/store/account/subscriptions?sku=${GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY}&package=${PLAY_STORE_PACKAGE_NAME}`;

export interface SubscriptionDetails {
  product: ProductSubscription;
  displayPrice: string | null;
  currency: string | null;
  offerToken: string | null;
  isPriceAvailable: boolean;
}

export interface RequestSubscriptionPurchaseOptions {
  obfuscatedAccountId: string;
  offerToken?: string | null;
}

let isConnected = false;
let connectionPromise: Promise<boolean> | null = null;

function isTransientBillingConnectionError(error: unknown): boolean {
  const errObj = error as { code?: unknown; message?: unknown } | null;
  const code = errObj?.code != null ? String(errObj.code).toLowerCase() : '';
  const message =
    errObj?.message != null
      ? String(errObj.message).toLowerCase()
      : error instanceof Error
        ? error.message.toLowerCase()
        : '';

  return (
    code === 'not-prepared' ||
    code === 'service-disconnected' ||
    code === 'service-unavailable' ||
    message.includes('not-prepared') ||
    message.includes('billing client not ready') ||
    message.includes('store service is not connected') ||
    message.includes('service is not connected') ||
    message.includes('service disconnected')
  );
}

/**
 * Inizializza la connessione con Google Play Billing.
 * Protetto contro chiamate concorrenti multiple.
 */
export async function initBillingConnection(): Promise<boolean> {
  if (isConnected) {
    return true;
  }
  if (connectionPromise) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    try {
      await initConnection();
      isConnected = true;
      return true;
    } catch (error) {
      console.warn('[BillingService] initConnection failed:', error);
      isConnected = false;
      return false;
    } finally {
      connectionPromise = null;
    }
  })();

  return connectionPromise;
}

/**
 * Chiude la connessione con Google Play Billing.
 */
export async function endBillingConnection(): Promise<void> {
  if (!isConnected) {
    return;
  }
  try {
    await endConnection();
  } catch (error) {
    console.warn('[BillingService] endConnection failed:', error);
  } finally {
    isConnected = false;
  }
}

/**
 * Restituisce se la connessione a Google Play Billing è attualmente attiva.
 */
export function isBillingConnected(): boolean {
  return isConnected;
}

/**
 * Recupera i dettagli del prodotto e il prezzo da Google Play Billing.
 * NON usa MAI prezzi hardcoded di fallback: se lo store non risponde o il prezzo
 * non è presente, espone isPriceAvailable: false e displayPrice: null.
 */
export async function fetchSubscriptionDetails(): Promise<SubscriptionDetails | null> {
  const connected = await initBillingConnection();
  if (!connected) {
    console.warn('[BillingService] fetchSubscriptionDetails: Google Play Billing non disponibile');
    return null;
  }

  try {
    const result = await fetchProducts({
      skus: [GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY],
      type: 'subs',
    });

    if (!result || !Array.isArray(result) || result.length === 0) {
      console.warn('[BillingService] Nessun prodotto restituito da Google Play per lo SKU indicato');
      return null;
    }

    const product = (result as ProductSubscription[]).find(
      (item) => item.id === GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY,
    );

    if (!product) {
      console.warn('[BillingService] SKU abbonamento non trovato nei risultati dello store');
      return null;
    }

    const androidProduct = product as { subscriptionOffers?: SubscriptionOffer[]; displayPrice?: string; currency?: string };
    const offers = androidProduct.subscriptionOffers || [];
    
    // Selezione sicura dell'offerta standard (esclude promo, trial e ambiguità)
    const selectedOffer = selectStandardSubscriptionOffer(offers);
    if (!selectedOffer) {
      console.warn('[BillingService] Offerta standard non identificabile univocamente per lo SKU:', GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY);
      return null;
    }

    const offerToken = selectedOffer.offerTokenAndroid || null;
    const rawDisplayPrice = selectedOffer.displayPrice || null;
    const rawCurrency = selectedOffer.currency || product.currency || null;

    const displayPrice = rawDisplayPrice && rawDisplayPrice.trim().length > 0 ? rawDisplayPrice.trim() : null;
    const currency = rawCurrency && rawCurrency.trim().length > 0 ? rawCurrency.trim() : null;
    const isPriceAvailable = displayPrice !== null && offerToken !== null;

    if (!isPriceAvailable) {
      return null;
    }

    return {
      product,
      displayPrice,
      currency,
      offerToken,
      isPriceAvailable,
    };
  } catch (error) {
    if (isTransientBillingConnectionError(error)) {
      isConnected = false;
    }
    console.warn('[BillingService] fetchSubscriptionDetails failed:', error);
    return null;
  }
}

/**
 * Avvia la procedura di acquisto dell'abbonamento con Google Play Billing.
 * Richiede obbligatoriamente obfuscatedAccountId (generato dal backend con HMAC-SHA256).
 */
export async function requestSubscriptionPurchase(
  options: RequestSubscriptionPurchaseOptions,
): Promise<void> {
  const accountId = options.obfuscatedAccountId?.trim();
  if (!accountId) {
    throw new Error('Billing account ID assente o non valido. Impossibile avviare l\'acquisto.');
  }

  const connected = await initBillingConnection();
  if (!connected) {
    throw new Error('Google Play Billing non disponibile sul dispositivo.');
  }

  const googleProps: {
    skus: string[];
    obfuscatedAccountId: string;
    subscriptionOffers?: { sku: string; offerToken: string }[];
  } = {
    skus: [GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY],
    obfuscatedAccountId: accountId,
  };

  if (options.offerToken && options.offerToken.trim()) {
    googleProps.subscriptionOffers = [
      {
        sku: GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY,
        offerToken: options.offerToken.trim(),
      },
    ];
  }

  await requestPurchase({
    request: {
      google: googleProps,
    },
    type: 'subs',
  });
}

export type AvailablePurchasesResult =
  | { status: 'SUCCESS'; purchases: Purchase[] }
  | { status: 'EMPTY'; purchases: [] }
  | { status: 'UNAVAILABLE'; reason: string }
  | { status: 'ERROR'; error: unknown };

/**
 * Recupera gli acquisti già disponibili per l'utente su Google Play (ripristino acquisti).
 * Restituisce una Discriminated Union che distingue successo con acquisti, successo senza acquisti
 * e indisponibilità tecnica / errori di connessione dello store.
 */
export async function fetchAvailablePurchases(): Promise<AvailablePurchasesResult> {
  const connected = await initBillingConnection();
  if (!connected) {
    console.warn('[BillingService] fetchAvailablePurchases: Google Play Billing non connesso o non disponibile');
    return { status: 'UNAVAILABLE', reason: 'BillingClient not connected' };
  }

  try {
    const purchases = await getAvailablePurchases();
    if (!Array.isArray(purchases)) {
      console.warn('[BillingService] getAvailablePurchases ha restituito un payload non valido (non-array):', purchases);
      return { status: 'ERROR', error: new Error('getAvailablePurchases did not return a valid array') };
    }
    if (purchases.length === 0) {
      return { status: 'EMPTY', purchases: [] };
    }
    return { status: 'SUCCESS', purchases };
  } catch (error) {
    if (isTransientBillingConnectionError(error)) {
      isConnected = false;
    }
    console.warn('[BillingService] getAvailablePurchases failed:', error);
    return { status: 'ERROR', error };
  }
}

/**
 * Apre la schermata di gestione degli abbonamenti su Google Play.
 * Prova prima il deep link diretto, con fallback su URL Web.
 */
export async function openManageSubscriptions(): Promise<void> {
  try {
    await deepLinkToSubscriptions({
      skuAndroid: GOOGLE_PLAY_PRODUCT_ID_PREMIUM_MONTHLY,
      packageNameAndroid: PLAY_STORE_PACKAGE_NAME,
    });
  } catch (error) {
    console.warn('[BillingService] deepLinkToSubscriptions fallito, fallback a URL Web:', error);
    try {
      const canOpen = await Linking.canOpenURL(PLAY_STORE_SUBSCRIPTIONS_WEB_URL);
      if (canOpen) {
        await Linking.openURL(PLAY_STORE_SUBSCRIPTIONS_WEB_URL);
      }
    } catch (linkError) {
      console.warn('[BillingService] Apertura URL Web abbonamenti fallita:', linkError);
    }
  }
}

/**
 * Registra il listener per gli acquisti completati.
 */
export function subscribePurchaseUpdated(
  listener: (purchase: Purchase) => void,
): () => void {
  const subscription = purchaseUpdatedListener(listener);
  return () => {
    subscription.remove();
  };
}

/**
 * Registra il listener per gli errori di acquisto.
 */
export function subscribePurchaseError(
  listener: (error: ExpoPurchaseError) => void,
): () => void {
  const subscription = purchaseErrorListener(listener);
  return () => {
    subscription.remove();
  };
}
