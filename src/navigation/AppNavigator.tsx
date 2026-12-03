import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { BottomTabBar, BottomTabBarProps, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import {
  createNavigationContainerRef,
  DefaultTheme,
  LinkingOptions,
  NavigationContainer,
} from '@react-navigation/native';
import { AdsConsentStatus } from 'react-native-google-mobile-ads';
import { Home, CarFront, Wrench, Wallet, User } from 'lucide-react-native';
import { useApp } from '../store/AppContext';
import { useBilling } from '../hooks/useBilling';
import { useShouldShowAds } from '../hooks/useShouldShowAds';
import { useAdsServiceState, prefetchAdsAtStartup } from '../services/adsService';
import { getAppColors } from '../theme/theme';
import { useThemePreference } from '../theme/ThemeContext';
import { extractResetTokenFromUrl } from '../utils/linkingUtils';
import { AdBanner } from '../components/ads/AdBanner';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { WelcomeScreen } from '../screens/auth/WelcomeScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen';
import { HomeScreen } from '../screens/home/HomeScreen';
import { GarageScreen } from '../screens/garage/GarageScreen';
import { CostsScreen } from '../screens/costs/CostsScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { ProfileEditScreen } from '../screens/profile/ProfileEditScreen';
import { DeleteAccountScreen } from '../screens/profile/DeleteAccountScreen';
import { VehicleDetailScreen } from '../screens/vehicle/VehicleDetailScreen';
import { VehicleFormScreen } from '../screens/vehicle/VehicleFormScreen';
import { PrimaryVehicleSelectionScreen } from '../screens/vehicle/PrimaryVehicleSelectionScreen';
import { MaintenanceFormScreen } from '../screens/maintenance/MaintenanceFormScreen';
import { MaintenanceDetailScreen } from '../screens/maintenance/MaintenanceDetailScreen';
import { MaintenanceHistoryScreen } from '../screens/maintenance/MaintenanceHistoryScreen';
import { MaintenanceActivityScreen } from '../screens/maintenance/MaintenanceActivityScreen';

export const navigationRef = createNavigationContainerRef<any>();

const RootStack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const linking: LinkingOptions<any> = {
  prefixes: [
    'mygarage://',
    'exp://',
  ],
  config: {
    screens: {
      ResetPassword: 'reset-password',
      ForgotPassword: 'forgot-password',
      Login: 'login',
      Register: 'register',
      Welcome: 'welcome',
    },
  },
};

const INITIAL_BILLING_GATE_TIMEOUT_MS = 3000;

type SessionAdDecision = {
  sessionKey: string;
  allowAdSlot: boolean;
};

const SessionAdContext = createContext<boolean>(false);

const MainTabBar: React.FC<BottomTabBarProps> = (props) => {
  const { isDarkMode } = useThemePreference();
  const colors = getAppColors(isDarkMode);
  const shouldShowAds = useShouldShowAds();
  const adsState = useAdsServiceState();
  const isSessionAdSlotAllowed = useContext(SessionAdContext);

  const isAdSlotActive =
    isSessionAdSlotAllowed &&
    (Platform.OS === 'android' || Platform.OS === 'ios') &&
    shouldShowAds &&
    adsState.canRequestAds;

  const effectiveTabBarProps: BottomTabBarProps = isAdSlotActive
    ? {
        ...props,
        insets: {
          ...props.insets,
          bottom: 0,
        },
      }
    : props;

  return (
    <View style={{ backgroundColor: colors.card }}>
      <BottomTabBar {...effectiveTabBarProps} />
      <AdBanner
        bottomInset={props.insets.bottom}
        isSessionAdSlotAllowed={isSessionAdSlotAllowed}
      />
    </View>
  );
};

const MainTabs = () => {
  const { isDarkMode } = useThemePreference();
  const colors = getAppColors(isDarkMode);
  const { t } = useTranslation();

  return (
    <Tab.Navigator
      tabBar={(props) => <MainTabBar {...props} />}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.card,
          paddingTop: 8,
          height: 72,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          fontFamily: 'Manrope_600SemiBold',
        },
        tabBarIcon: ({ color, size }) => {
          if (route.name === 'HomeTab') return <Home size={size} color={color} />;
          if (route.name === 'GarageTab') return <CarFront size={size} color={color} />;
          if (route.name === 'ActivitiesTab') return <Wrench size={size} color={color} />;
          if (route.name === 'CostsTab') return <Wallet size={size} color={color} />;
          return <User size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="HomeTab" component={HomeScreen} options={{ title: t('navigation.tabs.home') }} />
      <Tab.Screen name="GarageTab" component={GarageScreen} options={{ title: t('navigation.tabs.garage') }} />
      <Tab.Screen name="ActivitiesTab" component={MaintenanceActivityScreen} options={{ title: t('navigation.tabs.activities') }} />
      <Tab.Screen name="CostsTab" component={CostsScreen} options={{ title: t('navigation.tabs.costs') }} />
      <Tab.Screen name="ProfileTab" component={ProfileScreen} options={{ title: t('navigation.tabs.profile') }} />
    </Tab.Navigator>
  );
};

export const AppNavigator = () => {
  const { isAuthenticated, isInitializing, sessionOrigin, plan, getActiveSessionKey } = useApp();
  const { syncStatus, syncedSessionKey } = useBilling();
  const shouldShowAds = useShouldShowAds();
  const adsState = useAdsServiceState();
  const { isDarkMode } = useThemePreference();
  const colors = getAppColors(isDarkMode);
  const initialUrlHandledRef = React.useRef(false);
  const [timedOutSessionKey, setTimedOutSessionKey] = useState<string | null>(null);
  const sessionAdDecisionRef = useRef<SessionAdDecision | null>(null);

  const isMobilePlatform = Platform.OS === 'android' || Platform.OS === 'ios';
  const activeSessionKey = getActiveSessionKey();
  const isKnownNonAdAccount = Boolean(
    plan &&
      (plan.tier !== 'FREE' ||
        plan.isPremium !== false ||
        plan.isPermanent !== false ||
        plan.origin === 'GRANT' ||
        plan.grantType != null),
  );
  const isPotentiallyFreeAccount = Boolean(
    !isInitializing && isAuthenticated && activeSessionKey && plan && !isKnownNonAdAccount,
  );
  const isBillingSettledForSession = Boolean(
    activeSessionKey &&
      syncedSessionKey === activeSessionKey &&
      (syncStatus === 'EMPTY' ||
        syncStatus === 'NO_MATCHING_SKU' ||
        syncStatus === 'VERIFIED_PREMIUM' ||
        syncStatus === 'PURCHASE_UNVERIFIED'),
  );
  const isUmpInfoSettled = !isMobilePlatform || adsState.consentStatus !== AdsConsentStatus.UNKNOWN;
  const hasBillingGateTimedOut = Boolean(
    activeSessionKey && timedOutSessionKey === activeSessionKey,
  );
  const shouldWaitForInitialBillingGate =
    isPotentiallyFreeAccount &&
    (!isBillingSettledForSession || !isUmpInfoSettled) &&
    !hasBillingGateTimedOut;

  if (!isAuthenticated || !activeSessionKey) {
    sessionAdDecisionRef.current = null;
  } else if (!isInitializing && !shouldWaitForInitialBillingGate) {
    if (sessionAdDecisionRef.current?.sessionKey !== activeSessionKey) {
      const canAllowAdSlot =
        isMobilePlatform &&
        shouldShowAds &&
        adsState.canRequestAds &&
        isBillingSettledForSession &&
        !isKnownNonAdAccount;

      const isUmpConsentResolved =
        adsState.consentStatus !== AdsConsentStatus.UNKNOWN &&
        adsState.consentStatus !== AdsConsentStatus.REQUIRED &&
        !adsState.isInitializing;

      const isDefinitiveExclusion =
        !isMobilePlatform ||
        isKnownNonAdAccount ||
        (isBillingSettledForSession &&
          !shouldShowAds &&
          (syncStatus === 'VERIFIED_PREMIUM' || syncStatus === 'PURCHASE_UNVERIFIED')) ||
        (isBillingSettledForSession && isUmpConsentResolved && !adsState.canRequestAds);

      if (canAllowAdSlot) {
        sessionAdDecisionRef.current = {
          sessionKey: activeSessionKey,
          allowAdSlot: true,
        };
      } else if (isDefinitiveExclusion) {
        sessionAdDecisionRef.current = {
          sessionKey: activeSessionKey,
          allowAdSlot: false,
        };
      } else if (sessionAdDecisionRef.current !== null) {
        sessionAdDecisionRef.current = null;
      }
    }
  }

  const isSessionAdSlotAllowed = Boolean(
    activeSessionKey &&
      sessionAdDecisionRef.current?.sessionKey === activeSessionKey &&
      sessionAdDecisionRef.current.allowAdSlot,
  );

  useEffect(() => {
    if (shouldWaitForInitialBillingGate && !isUmpInfoSettled) {
      void prefetchAdsAtStartup();
    }
  }, [isUmpInfoSettled, shouldWaitForInitialBillingGate]);

  useEffect(() => {
    if (!shouldWaitForInitialBillingGate || !activeSessionKey) {
      return undefined;
    }

    const sessionSnapshot = activeSessionKey;
    const timeoutId = setTimeout(() => {
      setTimedOutSessionKey(sessionSnapshot);
    }, INITIAL_BILLING_GATE_TIMEOUT_MS);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [activeSessionKey, shouldWaitForInitialBillingGate]);

  const navTheme = {
    ...(isDarkMode ? { ...DefaultTheme, dark: true } : DefaultTheme),
    colors: {
      ...DefaultTheme.colors,
      background: colors.background,
      card: colors.card,
      border: colors.border,
      primary: colors.primary,
      text: colors.text,
      notification: colors.accent,
    },
  };

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const handleIncomingUrl = (url: string | null | undefined) => {
      if (!url || isAuthenticated) return;
      const token = extractResetTokenFromUrl(url);
      if (url.includes('reset-password') || token) {
        if (navigationRef.isReady()) {
          navigationRef.navigate('ResetPassword', { token: token ?? '' });
        } else {
          timeoutId = setTimeout(() => {
            if (navigationRef.isReady()) {
              navigationRef.navigate('ResetPassword', { token: token ?? '' });
            }
          }, 350);
        }
      }
    };

    if (!initialUrlHandledRef.current) {
      initialUrlHandledRef.current = true;
      void Linking.getInitialURL().then(handleIncomingUrl);
    }

    const subscription = Linking.addEventListener('url', ({ url }) => {
      handleIncomingUrl(url);
    });

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      subscription.remove();
    };
  }, [isAuthenticated]);

  const showLoadingScreen =
    isInitializing ||
    (shouldWaitForInitialBillingGate && sessionOrigin === 'RESTORE');

  if (showLoadingScreen) {
    return <LoadingScreen />;
  }

  const showAuthenticatedStack = isAuthenticated && !shouldWaitForInitialBillingGate;

  return (
    <SessionAdContext.Provider value={isSessionAdSlotAllowed}>
      <NavigationContainer ref={navigationRef} linking={linking} theme={navTheme}>
        <RootStack.Navigator screenOptions={{ headerShown: false }}>
          {!showAuthenticatedStack ? (
            <>
              <RootStack.Screen name="Welcome" component={WelcomeScreen} />
              <RootStack.Screen name="Login" component={LoginScreen} />
              <RootStack.Screen name="Register" component={RegisterScreen} />
              <RootStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
              <RootStack.Screen name="ResetPassword" component={ResetPasswordScreen} />
            </>
          ) : (
            <>
              <RootStack.Screen name="MainTabs" component={MainTabs} />
              <RootStack.Screen name="PrimaryVehicleSelection" component={PrimaryVehicleSelectionScreen} />
              <RootStack.Screen name="ProfileEdit" component={ProfileEditScreen} />
              <RootStack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
              <RootStack.Screen name="VehicleDetail" component={VehicleDetailScreen} />
              <RootStack.Screen name="VehicleForm" component={VehicleFormScreen} />
              <RootStack.Screen name="MaintenanceForm" component={MaintenanceFormScreen} />
              <RootStack.Screen name="MaintenanceDetail" component={MaintenanceDetailScreen} />
              <RootStack.Screen name="MaintenanceHistory" component={MaintenanceHistoryScreen} />
            </>
          )}
        </RootStack.Navigator>
      </NavigationContainer>
    </SessionAdContext.Provider>
  );
};
