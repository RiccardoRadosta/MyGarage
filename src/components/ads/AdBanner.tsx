import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import { useShouldShowAds } from '../../hooks/useShouldShowAds';
import {
  getBannerAdUnitId,
  initializeAdsWithConsent,
  useAdsServiceState,
} from '../../services/adsService';
import { useAppColors } from '../../theme/ThemeContext';

const STANDARD_BANNER_HEIGHT = 50;
const RETRY_DELAYS_MS = [2000, 5000] as const;

export type AdBannerProps = {
  bottomInset?: number;
  isSessionAdSlotAllowed?: boolean;
};

/**
 * Banner pubblicitario standard 320x50 dp ancorato sotto la barra di navigazione,
 * mostrato su tutte le schede principali esclusivamente ad utenti Free verificati
 * dopo il consenso UMP. Resta montato permanentemente in MainTabBar.
 */
export const AdBanner: React.FC<AdBannerProps> = ({
  bottomInset = 0,
  isSessionAdSlotAllowed = false,
}) => {
  const shouldShowAds = useShouldShowAds();
  const adsState = useAdsServiceState();
  const colors = useAppColors();

  const [hasLoadError, setHasLoadError] = useState(false);
  const [bannerAttemptKey, setBannerAttemptKey] = useState(0);

  const shouldShowAdsRef = useRef(shouldShowAds);
  shouldShowAdsRef.current = shouldShowAds;

  const initRetryCountRef = useRef(0);
  const initRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const bannerRetryCountRef = useRef(0);
  const bannerRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearInitRetryTimer = useCallback(() => {
    if (initRetryTimerRef.current !== null) {
      clearTimeout(initRetryTimerRef.current);
      initRetryTimerRef.current = null;
    }
  }, []);

  const clearBannerRetryTimer = useCallback(() => {
    if (bannerRetryTimerRef.current !== null) {
      clearTimeout(bannerRetryTimerRef.current);
      bannerRetryTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearInitRetryTimer();
      clearBannerRetryTimer();
    };
  }, [clearBannerRetryTimer, clearInitRetryTimer]);

  // Avvia consenso UMP + inizializzazione SDK quando l'utente è eleggibile, con retry limitati su errore transitorio
  useEffect(() => {
    if (!shouldShowAds) {
      clearInitRetryTimer();
      clearBannerRetryTimer();
      initRetryCountRef.current = 0;
      bannerRetryCountRef.current = 0;
      setHasLoadError(false);
      return;
    }

    if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
      return;
    }

    if (adsState.isInitialized) {
      clearInitRetryTimer();
      initRetryCountRef.current = 0;
      return;
    }

    if (adsState.isInitializing) {
      return;
    }

    if (!adsState.error) {
      clearInitRetryTimer();
      void initializeAdsWithConsent();
      return;
    }

    if (initRetryCountRef.current < RETRY_DELAYS_MS.length && initRetryTimerRef.current === null) {
      const delayMs = RETRY_DELAYS_MS[initRetryCountRef.current];
      initRetryCountRef.current += 1;
      initRetryTimerRef.current = setTimeout(() => {
        initRetryTimerRef.current = null;
        if (!shouldShowAdsRef.current) {
          return;
        }
        void initializeAdsWithConsent();
      }, delayMs);
    }
  }, [
    adsState.error,
    adsState.isInitialized,
    adsState.isInitializing,
    clearBannerRetryTimer,
    clearInitRetryTimer,
    shouldShowAds,
  ]);

  const isMobilePlatform = Platform.OS === 'android' || Platform.OS === 'ios';
  const canReserveSlot =
    isSessionAdSlotAllowed && isMobilePlatform && shouldShowAds && adsState.canRequestAds;
  const canRenderBannerAd =
    canReserveSlot && adsState.isInitialized && !adsState.error && !hasLoadError;

  if (!canReserveSlot) {
    return null;
  }

  return (
    <View
      style={[
        styles.container,
        {
          height: STANDARD_BANNER_HEIGHT + bottomInset,
          paddingBottom: bottomInset,
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View style={styles.bannerWrap}>
        {canRenderBannerAd ? (
          <BannerAd
            key={bannerAttemptKey}
            unitId={getBannerAdUnitId()}
            size={BannerAdSize.BANNER}
            requestOptions={{
              requestNonPersonalizedAdsOnly: false,
            }}
            onAdLoaded={() => {
              clearBannerRetryTimer();
              bannerRetryCountRef.current = 0;
              setHasLoadError(false);
            }}
            onAdFailedToLoad={(error) => {
              console.warn('[AdBanner] Caricamento banner non riuscito:', error.message);
              setHasLoadError(true);

              if (
                shouldShowAdsRef.current &&
                bannerRetryCountRef.current < RETRY_DELAYS_MS.length &&
                bannerRetryTimerRef.current === null
              ) {
                const delayMs = RETRY_DELAYS_MS[bannerRetryCountRef.current];
                bannerRetryCountRef.current += 1;
                bannerRetryTimerRef.current = setTimeout(() => {
                  bannerRetryTimerRef.current = null;
                  if (!shouldShowAdsRef.current) {
                    return;
                  }
                  setHasLoadError(false);
                  setBannerAttemptKey((prev) => prev + 1);
                }, delayMs);
              }
            }}
          />
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerWrap: {
    height: STANDARD_BANNER_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
