import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n, {
  AppLanguage,
  LANGUAGE_PREFERENCE_KEY,
  LanguagePreference,
  loadAndApplySavedLanguagePreference,
  resolveDeviceLanguage,
  resolveEffectiveLanguage,
} from './index';

type LanguageContextValue = {
  languagePreference: LanguagePreference;
  activeLanguage: AppLanguage;
  deviceLanguage: AppLanguage;
  isLanguageReady: boolean;
  setLanguagePreference: (preference: LanguagePreference) => Promise<void>;
};

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [languagePreference, setLanguagePreferenceState] = useState<LanguagePreference>('system');
  const [activeLanguage, setActiveLanguage] = useState<AppLanguage>(() => resolveDeviceLanguage());
  const [isLanguageReady, setIsLanguageReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        const preference = await loadAndApplySavedLanguagePreference();
        if (!cancelled) {
          setLanguagePreferenceState(preference);
          setActiveLanguage(resolveEffectiveLanguage(preference));
        }
      } finally {
        if (!cancelled) {
          setIsLanguageReady(true);
        }
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const setLanguagePreference = useCallback(async (preference: LanguagePreference) => {
    const effectiveLanguage = resolveEffectiveLanguage(preference);
    if (i18n.language !== effectiveLanguage) {
      await i18n.changeLanguage(effectiveLanguage);
    }
    setLanguagePreferenceState(preference);
    setActiveLanguage(effectiveLanguage);
    await AsyncStorage.setItem(LANGUAGE_PREFERENCE_KEY, preference).catch(() => undefined);
  }, []);

  const deviceLanguage = resolveDeviceLanguage();

  const value = useMemo<LanguageContextValue>(
    () => ({
      languagePreference,
      activeLanguage,
      deviceLanguage,
      isLanguageReady,
      setLanguagePreference,
    }),
    [activeLanguage, deviceLanguage, isLanguageReady, languagePreference, setLanguagePreference],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguagePreference = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguagePreference must be used within LanguageProvider');
  }
  return context;
};
