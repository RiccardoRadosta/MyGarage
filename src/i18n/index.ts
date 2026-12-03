import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ApiError } from '../services/api/ApiClient';
import { en } from './locales/en';
import { it } from './locales/it';

export type LanguagePreference = 'system' | 'it' | 'en';
export type AppLanguage = 'it' | 'en';

export const LANGUAGE_PREFERENCE_KEY = 'mygarage-language';

export const resolveDeviceLanguage = (): AppLanguage => {
  try {
    const primaryLocale = getLocales()[0];
    const languageCode = primaryLocale?.languageCode?.toLowerCase() ?? '';
    const languageTag = primaryLocale?.languageTag?.toLowerCase() ?? '';
    if (languageCode === 'en' || languageTag.startsWith('en-')) {
      return 'en';
    }
  } catch {
    // Fallback silenzioso su italiano se expo-localization non è disponibile
  }
  return 'it';
};

export const resolveEffectiveLanguage = (preference: LanguagePreference): AppLanguage => {
  if (preference === 'it' || preference === 'en') {
    return preference;
  }
  return resolveDeviceLanguage();
};

export const getFormattingLocale = (): string => (i18n.language === 'en' ? 'en-US' : 'it-IT');

const MAINTENANCE_TYPE_KEY_MAP: Record<string, string> = {
  'Cambio olio': 'maintenanceTypes.oilChange',
  Tagliando: 'maintenanceTypes.service',
  'Freni / pastiglie': 'maintenanceTypes.brakes',
  'Cambio gomme': 'maintenanceTypes.tires',
  'Cambio tergicristalli': 'maintenanceTypes.wipers',
  Revisione: 'maintenanceTypes.inspection',
  Batteria: 'maintenanceTypes.battery',
  Distribuzione: 'maintenanceTypes.timing',
  Bollo: 'maintenanceTypes.roadTax',
  Assicurazione: 'maintenanceTypes.insurance',
  Altro: 'maintenanceTypes.other',
};

export const translateMaintenanceType = (type: string): string => {
  const key = MAINTENANCE_TYPE_KEY_MAP[type];
  return key ? i18n.t(key) : type;
};

const API_ERROR_CODE_KEYS: Record<string, string> = {
  API_NOT_CONFIGURED: 'errors.apiNotConfigured',
  NETWORK_ERROR: 'errors.networkError',
  UNAUTHORIZED: 'errors.unauthorized',
  INVALID_CREDENTIALS: 'errors.unauthorized',
  FORBIDDEN: 'errors.forbidden',
  NOT_FOUND: 'errors.notFound',
  CONFLICT: 'errors.conflict',
  EMAIL_ALREADY_EXISTS: 'errors.conflict',
  TOO_MANY_REQUESTS: 'errors.tooManyRequests',
  RATE_LIMITED: 'errors.tooManyRequests',
  INVALID_TOKEN: 'errors.invalidToken',
  TOKEN_EXPIRED: 'errors.invalidToken',
};

export const getTranslatedErrorMessage = (error: unknown, fallbackKey = 'errors.genericTryAgain'): string => {
  if (error instanceof ApiError) {
    if (error.code && API_ERROR_CODE_KEYS[error.code]) {
      return i18n.t(API_ERROR_CODE_KEYS[error.code]);
    }
    if (error.status === 0) return i18n.t('errors.networkError');
    if (error.status === 401) return i18n.t('errors.unauthorized');
    if (error.status === 403) return i18n.t('errors.forbidden');
    if (error.status === 404) return i18n.t('errors.notFound');
    if (error.status === 409) return i18n.t('errors.conflict');
    if (error.status === 429) return i18n.t('errors.tooManyRequests');
    if (error.status >= 500) return i18n.t('errors.serverError');
    if (i18n.language === 'it' && error.message?.trim()) {
      return error.message;
    }
    return i18n.t(fallbackKey);
  }

  if (i18n.language === 'it' && error instanceof Error && error.message?.trim()) {
    return error.message;
  }
  return i18n.t(fallbackKey);
};

export const isValidLanguagePreference = (value: unknown): value is LanguagePreference =>
  value === 'system' || value === 'it' || value === 'en';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: {
      it: { translation: it },
      en: { translation: en },
    },
    lng: resolveDeviceLanguage(),
    fallbackLng: 'it',
    supportedLngs: ['it', 'en'],
    interpolation: {
      escapeValue: false,
    },
  });
}

export const loadAndApplySavedLanguagePreference = async (): Promise<LanguagePreference> => {
  let preference: LanguagePreference = 'system';
  try {
    const stored = await AsyncStorage.getItem(LANGUAGE_PREFERENCE_KEY);
    if (isValidLanguagePreference(stored)) {
      preference = stored;
    }
  } catch {
    preference = 'system';
  }

  const effectiveLanguage = resolveEffectiveLanguage(preference);
  if (i18n.language !== effectiveLanguage) {
    await i18n.changeLanguage(effectiveLanguage);
  }

  return preference;
};

export default i18n;
