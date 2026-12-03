import React, { useEffect } from 'react';
import { AppState } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AdsConsentStatus } from 'react-native-google-mobile-ads';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/manrope';
import { MD3DarkTheme, MD3LightTheme, PaperProvider } from 'react-native-paper';
import { AppProvider, useApp } from './src/store/AppContext';
import { BillingProvider } from './src/hooks/useBilling';
import { PremiumModal } from './src/components/common/PremiumModal';
import { registerPremiumModalOpener } from './src/utils/navigationUtils';
import { AppNavigator } from './src/navigation/AppNavigator';
import { getAppColors } from './src/theme/theme';
import { ThemeProvider, useThemePreference } from './src/theme/ThemeContext';
import { LanguageProvider, useLanguagePreference } from './src/i18n/LanguageContext';
import { LoadingScreen } from './src/components/common/LoadingScreen';
import { getAdsState, prefetchAdsAtStartup } from './src/services/adsService';

const PremiumModalHost: React.FC = () => {
  const { isPremiumModalVisible, closePremiumModal, openPremiumModal } = useApp();

  useEffect(() => {
    registerPremiumModalOpener(openPremiumModal);
    return () => registerPremiumModalOpener(null);
  }, [openPremiumModal]);

  return <PremiumModal visible={isPremiumModalVisible} onClose={closePremiumModal} />;
};

const ThemedApp = () => {
  const { isDarkMode } = useThemePreference();
  const colors = getAppColors(isDarkMode);
  const basePaperTheme = isDarkMode ? MD3DarkTheme : MD3LightTheme;
  const paperTheme = {
    ...basePaperTheme,
    colors: {
      ...basePaperTheme.colors,
      primary: colors.primary,
      background: colors.background,
      surface: colors.card,
      onSurface: colors.text,
      onSurfaceVariant: colors.muted,
      outline: colors.border,
    },
    fonts: {
      ...basePaperTheme.fonts,
      bodyLarge: { ...basePaperTheme.fonts.bodyLarge, fontFamily: 'Manrope_500Medium' },
      bodyMedium: { ...basePaperTheme.fonts.bodyMedium, fontFamily: 'Manrope_500Medium' },
      bodySmall: { ...basePaperTheme.fonts.bodySmall, fontFamily: 'Manrope_500Medium' },
      labelLarge: { ...basePaperTheme.fonts.labelLarge, fontFamily: 'Manrope_600SemiBold' },
      labelMedium: { ...basePaperTheme.fonts.labelMedium, fontFamily: 'Manrope_600SemiBold' },
      labelSmall: { ...basePaperTheme.fonts.labelSmall, fontFamily: 'Manrope_500Medium' },
    },
  };

  return (
    <PaperProvider theme={paperTheme}>
      <AppProvider>
        <BillingProvider>
          <StatusBar style={isDarkMode ? 'light' : 'dark'} />
          <AppNavigator />
          <PremiumModalHost />
        </BillingProvider>
      </AppProvider>
    </PaperProvider>
  );
};

const AppBootstrap: React.FC<{ fontsLoaded: boolean }> = ({ fontsLoaded }) => {
  const { isLanguageReady } = useLanguagePreference();

  if (!fontsLoaded || !isLanguageReady) {
    return <LoadingScreen isFontLoading />;
  }

  return <ThemedApp />;
};

export default function App() {
  const [fontsLoaded] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });

  // Avvia UMP (e MobileAds se consentito) all'avvio dell'app, e ritenta al ritorno in foreground solo se non risolto/in errore
  useEffect(() => {
    void prefetchAdsAtStartup();

    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState !== 'active') {
        return;
      }
      const adsState = getAdsState();
      if (
        !adsState.isInitialized &&
        !adsState.isInitializing &&
        (adsState.error !== null || adsState.consentStatus === AdsConsentStatus.UNKNOWN)
      ) {
        void prefetchAdsAtStartup();
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <LanguageProvider>
          <AppBootstrap fontsLoaded={fontsLoaded} />
        </LanguageProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
