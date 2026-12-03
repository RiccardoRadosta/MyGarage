import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react-native';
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
import { signInWithGoogle } from '../../services/googleAuth';
import { getTranslatedErrorMessage } from '../../i18n';

type Props = NativeStackScreenProps<any>;

export const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const { login, loginWithGoogle, isAuthenticated, sessionOrigin } = useApp();
  const colors = useAppColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [email, setEmail] = useState(apiClient.isConfigured ? '' : 'marco@ilmioGarage.it');
  const [password, setPassword] = useState(apiClient.isConfigured ? '' : '123456');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [dialog, setDialog] = useState<{ title: string; message: string } | null>(null);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  const isWaitingForSessionGate = isAuthenticated;
  const isEmailBusy = isSubmitting || (isWaitingForSessionGate && sessionOrigin === 'LOGIN');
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

  const handleBack = () => {
    if (isAnyBusy) return;
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('Welcome');
    }
  };

  const handleLogin = async () => {
    if (isAnyBusy) return;
    const nextErrors: typeof errors = {};
    if (!email.trim()) nextErrors.email = t('auth.login.errors.emailRequired');
    if (!password.trim()) nextErrors.password = t('auth.login.errors.passwordRequired');
    const minimumPasswordLength = apiClient.isConfigured ? 8 : 6;
    if (password && password.length < minimumPasswordLength) {
      nextErrors.password = t('auth.login.errors.passwordMinLength', {
        count: minimumPasswordLength,
      });
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const ok = await login(email, password);
      if (!ok) {
        setDialog({
          title: t('auth.login.errors.failedTitle'),
          message: t('auth.login.errors.invalidCredentials'),
        });
      }
    } catch (error) {
      setDialog({
        title: t('auth.login.errors.failedTitle'),
        message: getTranslatedErrorMessage(error),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (isAnyBusy) return;
    setIsGoogleSubmitting(true);
    let pendingToken: string | null = null;
    try {
      const result = await signInWithGoogle();
      if (!result.success && result.cancelled) {
        return;
      }
      if (result.success) {
        pendingToken = result.idToken;
        const ok = await loginWithGoogle(result.idToken);
        if (!ok) {
          setDialog({
            title: t('auth.login.errors.failedTitle'),
            message: t('auth.login.errors.googleIncomplete'),
          });
        }
      }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'LEGAL_CONSENT_REQUIRED') {
          if (pendingToken) {
            navigation.navigate('Register', { pendingGoogleIdToken: pendingToken });
          } else {
            navigation.navigate('Register');
          }
          return;
        }
        if (error.status === 409) {
          setDialog({
            title: t('auth.login.errors.googleConflictTitle'),
            message: t('auth.login.errors.googleConflictMessage'),
          });
          return;
        }
        if (error.status === 401) {
          setDialog({
            title: t('auth.login.errors.failedTitle'),
            message: t('auth.login.errors.googleTokenInvalid'),
          });
          return;
        }
      }
      setDialog({
        title: t('auth.login.errors.googleFailedTitle'),
        message: getTranslatedErrorMessage(error, 'auth.login.errors.googleGeneric'),
      });
    } finally {
      setIsGoogleSubmitting(false);
    }
  };

  return (
    <ScreenShell>
      <ScreenContextHeader label={t('auth.login.contextLabel')} onBack={handleBack} />

      <View style={styles.headerBlock}>
        <Text style={styles.title}>{t('auth.login.title')}</Text>
        <Text style={styles.subtitle}>{t('auth.login.subtitle')}</Text>
      </View>

      <View style={styles.formCard}>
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
            label={t('auth.login.emailLabel')}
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
            label={t('auth.login.passwordLabel')}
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

        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('ForgotPassword')}
          style={styles.forgotPasswordPressable}
          disabled={isAnyBusy}
        >
          <Text style={styles.forgotPasswordText}>{t('auth.login.forgotPassword')}</Text>
        </Pressable>

        <ActionButton
          title={t('auth.login.submit')}
          loading={isEmailBusy}
          loadingTitle={t('auth.login.submitting')}
          disabled={isAnyBusy}
          onPress={handleLogin}
          fullWidth
          style={styles.button}
        />
      </View>

      <Text style={styles.footerText}>
        {t('auth.login.noAccount')}{' '}
        <Text
          style={styles.link}
          onPress={() => {
            if (!isAnyBusy) {
              navigation.navigate('Register');
            }
          }}
        >
          {t('auth.login.registerLink')}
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
    errorText: {
      color: colors.danger,
      fontSize: 12,
      fontFamily: 'Manrope_600SemiBold',
      marginTop: 4,
    },
    forgotPasswordPressable: {
      alignSelf: 'flex-end',
      marginTop: 4,
      marginBottom: appSpacing.sm,
      paddingVertical: 6,
    },
    forgotPasswordText: {
      color: colors.primary,
      fontFamily: 'Manrope_700Bold',
      fontSize: 13,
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
