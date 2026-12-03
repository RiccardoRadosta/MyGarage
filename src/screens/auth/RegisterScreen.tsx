import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react-native';
import { TextInput } from 'react-native-paper';
import { ScreenShell } from '../../components/common/ScreenShell';
import { ActionButton } from '../../components/common/ActionButton';
import { AppDialog } from '../../components/common/AppDialog';
import { ScreenContextHeader } from '../../components/common/ScreenContextHeader';
import { useApp } from '../../store/AppContext';
import { AppColors, appRadius, appShadows, appSpacing, appTypography } from '../../theme/theme';
import { useAppColors } from '../../theme/ThemeContext';
import { ApiError, apiClient } from '../../services/api/ApiClient';
import { GoogleSignInButton } from '../../components/auth/GoogleSignInButton';
import { LegalConsentsField } from '../../components/auth/LegalConsentsField';
import { buildAcceptedLegalConsents } from '../../constants/legal';
import { signInWithGoogle } from '../../services/googleAuth';
import { getTranslatedErrorMessage } from '../../i18n';

type Props = NativeStackScreenProps<any>;

export const RegisterScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { register, loginWithGoogle, isAuthenticated, sessionOrigin } = useApp();
  const colors = useAppColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const routePendingToken =
    typeof route?.params?.pendingGoogleIdToken === 'string' && route.params.pendingGoogleIdToken.trim()
      ? route.params.pendingGoogleIdToken
      : null;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [pendingGoogleIdToken, setPendingGoogleIdToken] = useState<string | null>(routePendingToken);
  const pendingGoogleIdTokenRef = useRef<string | null>(routePendingToken);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const isWaitingForSessionGate = isAuthenticated;
  const isRegisterBusy = isSubmitting || (isWaitingForSessionGate && sessionOrigin === 'REGISTER');
  const isGoogleBusy =
    isGoogleSubmitting || (isWaitingForSessionGate && sessionOrigin === 'GOOGLE_LOGIN');
  const isAnyBusy = isSubmitting || isGoogleSubmitting || isWaitingForSessionGate;

  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !isAnyBusy });

    if (!isAnyBusy) {
      return undefined;
    }

    const unsubscribeBeforeRemove = navigation.addListener('beforeRemove', (event) => {
      event.preventDefault();
    });

    return () => {
      unsubscribeBeforeRemove();
    };
  }, [isAnyBusy, navigation]);

  useFocusEffect(
    useCallback(() => {
      if (!isAnyBusy) {
        return undefined;
      }

      const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
      return () => {
        subscription.remove();
      };
    }, [isAnyBusy]),
  );
  const [dialog, setDialog] = useState<{ title: string; message: string } | null>(null);
  const [errors, setErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
    acceptedTerms?: string;
    acceptedPrivacy?: string;
  }>({});

  useEffect(() => {
    if (routePendingToken) {
      pendingGoogleIdTokenRef.current = routePendingToken;
      setPendingGoogleIdToken(routePendingToken);
    }
  }, [routePendingToken]);

  useEffect(() => {
    return () => {
      pendingGoogleIdTokenRef.current = null;
      setPendingGoogleIdToken(null);
    };
  }, []);

  const inputTheme = useMemo(
    () => ({
      colors: {
        primary: colors.primary,
        background: colors.card,
        error: colors.danger,
        onSurface: colors.text,
        onSurfaceVariant: colors.muted,
        outline: colors.border,
      },
    }),
    [colors],
  );

  const clearPendingGoogleToken = (targetToken: string | null) => {
    if (!targetToken) {
      return;
    }
    if (pendingGoogleIdTokenRef.current === targetToken) {
      pendingGoogleIdTokenRef.current = null;
      setPendingGoogleIdToken(null);
    }
    if (route?.params?.pendingGoogleIdToken === targetToken) {
      navigation.setParams({ pendingGoogleIdToken: undefined });
    }
  };

  const handleBack = () => {
    if (isAnyBusy) return;
    clearPendingGoogleToken(pendingGoogleIdTokenRef.current);
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('Welcome');
    }
  };

  const validateLegalConsents = (): boolean => {
    const termsErr = acceptedTerms ? undefined : t('auth.legalConsents.termsRequired');
    const privacyErr = acceptedPrivacy ? undefined : t('auth.legalConsents.privacyRequired');
    setErrors((prev) => ({
      ...prev,
      acceptedTerms: termsErr,
      acceptedPrivacy: privacyErr,
    }));
    return !termsErr && !privacyErr;
  };

  const handleRegister = async () => {
    if (isAnyBusy) return;
    const tokenAtStart = pendingGoogleIdTokenRef.current;
    const nextErrors: typeof errors = {};
    if (!name.trim()) nextErrors.name = t('auth.register.errors.nameRequired');
    if (!email.trim()) nextErrors.email = t('auth.register.errors.emailRequired');
    if (!password.trim()) nextErrors.password = t('auth.login.errors.passwordRequired');
    const minimumPasswordLength = apiClient.isConfigured ? 8 : 6;
    if (password && password.length < minimumPasswordLength) {
      nextErrors.password = t('auth.register.errors.passwordMinLength', {
        count: minimumPasswordLength,
      });
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = t('auth.register.errors.passwordMismatch');
    }
    if (!acceptedTerms) nextErrors.acceptedTerms = t('auth.legalConsents.termsRequired');
    if (!acceptedPrivacy) {
      nextErrors.acceptedPrivacy = t('auth.legalConsents.privacyRequired');
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const ok = await register(name, email, password, confirmPassword, buildAcceptedLegalConsents());
      if (!ok) {
        setDialog({
          title: t('auth.register.errors.failedTitle'),
          message: t('auth.register.errors.failedMessage'),
        });
        return;
      }
      clearPendingGoogleToken(tokenAtStart);
    } catch (error) {
      setDialog({
        title: t('auth.register.errors.failedTitle'),
        message: getTranslatedErrorMessage(error),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (isAnyBusy) return;
    if (!validateLegalConsents()) {
      return;
    }

    setIsGoogleSubmitting(true);
    let idToken: string | null = pendingGoogleIdTokenRef.current;
    try {
      if (!idToken) {
        const result = await signInWithGoogle();
        if (!result.success && result.cancelled) {
          return;
        }
        if (result.success) {
          idToken = result.idToken;
          pendingGoogleIdTokenRef.current = idToken;
          setPendingGoogleIdToken(idToken);
        }
      }

      if (!idToken) {
        return;
      }

      const ok = await loginWithGoogle(idToken, buildAcceptedLegalConsents());
      if (!ok) {
        setDialog({
          title: t('auth.register.errors.failedTitle'),
          message: t('auth.register.errors.googleIncomplete'),
        });
        return;
      }
      clearPendingGoogleToken(idToken);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'LEGAL_CONSENT_REQUIRED') {
          validateLegalConsents();
          return;
        }
        if (error.status === 409) {
          clearPendingGoogleToken(idToken);
          setDialog({
            title: t('auth.login.errors.googleConflictTitle'),
            message: t('auth.login.errors.googleConflictMessage'),
          });
          return;
        }
        if (error.status === 401) {
          clearPendingGoogleToken(idToken);
          setDialog({
            title: t('auth.login.errors.failedTitle'),
            message: t('auth.login.errors.googleTokenInvalid'),
          });
          return;
        }
      }
      setDialog({
        title: t('auth.register.errors.googleFailedTitle'),
        message: getTranslatedErrorMessage(error, 'auth.register.errors.googleGeneric'),
      });
    } finally {
      setIsGoogleSubmitting(false);
    }
  };

  return (
    <ScreenShell>
      <ScreenContextHeader label={t('auth.register.contextLabel')} onBack={handleBack} />

      <View style={styles.headerBlock}>
        <Text style={styles.title}>{t('auth.register.title')}</Text>
        <Text style={styles.subtitle}>{t('auth.register.subtitle')}</Text>
      </View>

      <View style={styles.formCard}>
        {pendingGoogleIdToken ? (
          <Text style={styles.pendingGoogleHint}>
            {t('auth.register.pendingGoogleHint')}
          </Text>
        ) : null}

        <GoogleSignInButton
          onPress={handleGoogleLogin}
          loading={isGoogleBusy}
          disabled={isAnyBusy}
        />

        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>{t('common.or')}</Text>
          <View style={styles.dividerLine} />
        </View>

        <View style={styles.inputWrapper}>
          <TextInput
            label={t('auth.register.nameLabel')}
            mode="outlined"
            value={name}
            onChangeText={(val) => {
              setName(val);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            error={!!errors.name}
            editable={!isAnyBusy}
            theme={inputTheme}
            style={styles.fieldInput}
            left={<TextInput.Icon icon={() => <User size={18} color={colors.primary} strokeWidth={2} />} />}
          />
          {errors.name ? <Text style={styles.errorText}>{errors.name}</Text> : null}
        </View>

        <View style={styles.inputWrapper}>
          <TextInput
            label={t('auth.register.emailLabel')}
            mode="outlined"
            value={email}
            onChangeText={(val) => {
              setEmail(val);
              if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            error={!!errors.email}
            editable={!isAnyBusy}
            theme={inputTheme}
            style={styles.fieldInput}
            left={<TextInput.Icon icon={() => <Mail size={18} color={colors.primary} strokeWidth={2} />} />}
          />
          {errors.email ? <Text style={styles.errorText}>{errors.email}</Text> : null}
        </View>

        <View style={styles.inputWrapper}>
          <TextInput
            label={t('auth.register.passwordLabel')}
            mode="outlined"
            value={password}
            onChangeText={(val) => {
              setPassword(val);
              if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
            }}
            secureTextEntry={!showPassword}
            error={!!errors.password}
            editable={!isAnyBusy}
            theme={inputTheme}
            style={styles.fieldInput}
            left={<TextInput.Icon icon={() => <Lock size={18} color={colors.primary} strokeWidth={2} />} />}
            right={(
              <TextInput.Icon
                accessibilityLabel={showPassword ? t('common.hidePassword') : t('common.showPassword')}
                onPress={() => setShowPassword((visible) => !visible)}
                icon={({ color, size }) => (
                  showPassword ? <EyeOff size={size} color={color} /> : <Eye size={size} color={color} />
                )}
              />
            )}
          />
          {errors.password ? <Text style={styles.errorText}>{errors.password}</Text> : null}
        </View>

        <View style={styles.inputWrapper}>
          <TextInput
            label={t('auth.register.confirmPasswordLabel')}
            mode="outlined"
            value={confirmPassword}
            onChangeText={(val) => {
              setConfirmPassword(val);
              if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
            }}
            secureTextEntry={!showConfirmPassword}
            error={!!errors.confirmPassword}
            editable={!isAnyBusy}
            theme={inputTheme}
            style={styles.fieldInput}
            left={<TextInput.Icon icon={() => <Lock size={18} color={colors.primary} strokeWidth={2} />} />}
            right={(
              <TextInput.Icon
                accessibilityLabel={
                  showConfirmPassword ? t('common.hideConfirmPassword') : t('common.showConfirmPassword')
                }
                onPress={() => setShowConfirmPassword((visible) => !visible)}
                icon={({ color, size }) => (
                  showConfirmPassword ? <EyeOff size={size} color={color} /> : <Eye size={size} color={color} />
                )}
              />
            )}
          />
          {errors.confirmPassword ? <Text style={styles.errorText}>{errors.confirmPassword}</Text> : null}
        </View>

        <LegalConsentsField
          acceptedTerms={acceptedTerms}
          acceptedPrivacy={acceptedPrivacy}
          onToggleTerms={() => {
            setAcceptedTerms((prev) => !prev);
            if (errors.acceptedTerms) setErrors((prev) => ({ ...prev, acceptedTerms: undefined }));
          }}
          onTogglePrivacy={() => {
            setAcceptedPrivacy((prev) => !prev);
            if (errors.acceptedPrivacy) setErrors((prev) => ({ ...prev, acceptedPrivacy: undefined }));
          }}
          termsError={errors.acceptedTerms}
          privacyError={errors.acceptedPrivacy}
          disabled={isAnyBusy}
        />

        <ActionButton
          title={t('auth.register.submit')}
          loading={isRegisterBusy}
          loadingTitle={t('auth.register.submitting')}
          disabled={isAnyBusy}
          onPress={handleRegister}
          fullWidth
          style={styles.button}
        />
      </View>

      <Text style={styles.footerText}>
        {t('auth.register.hasAccount')}{' '}
        <Text style={styles.link} onPress={() => navigation.navigate('Login')}>
          {t('auth.register.loginLink')}
        </Text>
      </Text>

      <AppDialog
        visible={dialog !== null}
        title={dialog?.title ?? ''}
        message={dialog?.message ?? ''}
        onDismiss={() => setDialog(null)}
      />
    </ScreenShell>
  );
};

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    headerBlock: {
      marginTop: appSpacing.sm,
      marginBottom: appSpacing.lg,
    },
    title: {
      ...appTypography.title,
      fontSize: 28,
      lineHeight: 34,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      color: colors.text,
    },
    subtitle: {
      ...appTypography.caption,
      color: colors.muted,
      fontSize: 14,
      lineHeight: 20,
      marginTop: 4,
      fontFamily: 'Manrope_500Medium',
    },
    formCard: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      padding: appSpacing.lg,
      ...appShadows.subtle,
    },
    dividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginVertical: appSpacing.md,
    },
    dividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: colors.border,
    },
    dividerText: {
      marginHorizontal: appSpacing.md,
      color: colors.muted,
      fontSize: 12,
      fontFamily: 'Manrope_600SemiBold',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    inputWrapper: {
      marginBottom: appSpacing.sm,
    },
    fieldInput: {
      backgroundColor: colors.card,
    },
    pendingGoogleHint: {
      ...appTypography.caption,
      color: colors.primary,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: 'Manrope_600SemiBold',
      marginBottom: appSpacing.xs,
    },
    errorText: {
      color: colors.danger,
      fontSize: 12,
      fontFamily: 'Manrope_600SemiBold',
      marginTop: 4,
    },
    button: {
      marginTop: appSpacing.sm,
    },
    footerText: {
      textAlign: 'center',
      color: colors.muted,
      fontFamily: 'Manrope_500Medium',
      fontSize: 14,
      marginTop: appSpacing.xl,
      marginBottom: appSpacing.md,
    },
    link: {
      color: colors.primary,
      fontFamily: 'Manrope_700Bold',
    },
  });
