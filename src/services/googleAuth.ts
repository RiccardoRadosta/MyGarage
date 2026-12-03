import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import i18n from '../i18n';

let isInitialized = false;

export const initGoogleSignIn = (): void => {
  if (isInitialized) return;
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  GoogleSignin.configure({
    webClientId: webClientId || undefined,
    offlineAccess: false,
    scopes: ['email', 'profile'],
  });
  isInitialized = true;
};

export type GoogleSignInResult =
  | { success: true; idToken: string; email: string | null }
  | { success: false; cancelled: true };

export type SignInWithGoogleOptions = {
  requireFreshAccountSelection?: boolean;
};

export const signInWithGoogle = async (
  options?: SignInWithGoogleOptions,
): Promise<GoogleSignInResult> => {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  if (!webClientId) {
    throw new Error(i18n.t('googleAuthErrors.missingClientId'));
  }

  initGoogleSignIn();

  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

  // Assicura che non rimanga un account precedentemente selezionato in cache,
  // così da mostrare sempre il selettore account Google a ogni tentativo
  const signedOut = await signOutGoogle();
  if (!signedOut && options?.requireFreshAccountSelection) {
    throw new Error(i18n.t('googleAuthErrors.signOutBeforeReauthFailed'));
  }

  try {
    const response = await GoogleSignin.signIn();

    if (response.type === 'cancelled') {
      return { success: false, cancelled: true };
    }

    if (response.type === 'success') {
      const idToken = response.data.idToken;
      if (!idToken) {
        await signOutGoogle();
        throw new Error(i18n.t('googleAuthErrors.missingIdToken'));
      }
      const email = response.data.user?.email?.trim() || null;
      return { success: true, idToken, email };
    }

    return { success: false, cancelled: true };
  } catch (error: any) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) {
        return { success: false, cancelled: true };
      }
      if (error.code === statusCodes.IN_PROGRESS) {
        throw new Error(i18n.t('googleAuthErrors.signInInProgress'));
      }
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error(i18n.t('googleAuthErrors.playServicesUnavailable'));
      }
    }
    await signOutGoogle();
    throw error;
  }
};

export const signOutGoogle = async (): Promise<boolean> => {
  try {
    initGoogleSignIn();
    await GoogleSignin.signOut();
    return true;
  } catch (error) {
    if (__DEV__) {
      console.warn(
        '[GoogleAuth] GoogleSignin.signOut non riuscito:',
        error instanceof Error ? error.name : 'UnknownError',
      );
    }
    return false;
  }
};
