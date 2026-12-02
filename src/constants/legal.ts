import { Linking } from 'react-native';

export const TERMS_OF_SERVICE_URL = 'https://www.sailstudio.it/termini-servizio-mygarage' as const;
export const PRIVACY_POLICY_URL = 'https://www.sailstudio.it/privacy-policy-mygarage' as const;

export const TERMS_VERSION = '1.0' as const;
export const PRIVACY_VERSION = '1.0' as const;

export type LegalConsentsPayload = {
  acceptedTerms: boolean;
  acceptedPrivacy: boolean;
  termsVersion: string;
  privacyVersion: string;
};

export function buildAcceptedLegalConsents(): LegalConsentsPayload {
  return {
    acceptedTerms: true,
    acceptedPrivacy: true,
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
  };
}

export async function openLegalUrl(url: string): Promise<boolean> {
  try {
    const supported = await Linking.canOpenURL(url);
    if (!supported) {
      return false;
    }
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
