import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { TextInput } from 'react-native-paper';
import {
  AlertTriangle,
  CheckSquare,
  ExternalLink,
  Eye,
  EyeOff,
  ShieldAlert,
  Square,
  Trash2,
} from 'lucide-react-native';
import { ActionButton } from '../../components/common/ActionButton';
import { AppDialog, AppDialogOptions } from '../../components/common/AppDialog';
import { ScreenContextHeader } from '../../components/common/ScreenContextHeader';
import { ScreenShell } from '../../components/common/ScreenShell';
import { useBilling } from '../../hooks/useBilling';
import { ApiError } from '../../services/api/ApiClient';
import { DeleteAccountRequest } from '../../services/api/contracts';
import { signInWithGoogle } from '../../services/googleAuth';
import { useApp } from '../../store/AppContext';
import { AppColors, appRadius, appShadows, appSpacing, appTypography } from '../../theme/theme';
import { useAppColors } from '../../theme/ThemeContext';
import { getTranslatedErrorMessage } from '../../i18n';

type Props = NativeStackScreenProps<any>;

export const DeleteAccountScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const { user, plan, deleteAccount } = useApp();
  const { openManageSubscriptions } = useBilling();
  const colors = useAppColors();
  const styles = createStyles(colors);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [googleIdToken, setGoogleIdToken] = useState<string | null>(null);
  const [googleAccountEmail, setGoogleAccountEmail] = useState<string | null>(null);
  const [isVerifyingGoogle, setIsVerifyingGoogle] = useState(false);

  const [forceSubscriptionWarning, setForceSubscriptionWarning] = useState(false);
  const [hasConfirmedSubscriptionWarning, setHasConfirmedSubscriptionWarning] = useState(false);
  const [hasConfirmedDeletion, setHasConfirmedDeletion] = useState(false);

  const [isFinalConfirmDialogVisible, setIsFinalConfirmDialogVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoDialog, setInfoDialog] = useState<AppDialogOptions | null>(null);

  const hasPassword = Boolean(user?.hasPassword);
  const hasGoogleAccount = Boolean(user?.hasGoogleAccount);
  const hasSupportedAuthMethod = hasPassword || hasGoogleAccount;
  const requiresPassword = hasPassword;
  const requiresGoogleReauth = !hasPassword && hasGoogleAccount;
  const normalizedUserEmail = user?.email?.trim().toLowerCase() ?? null;
  const normalizedGoogleEmail = googleAccountEmail?.trim().toLowerCase() ?? null;
  const hasGoogleEmailMismatch = Boolean(
    requiresGoogleReauth &&
      googleIdToken &&
      normalizedUserEmail &&
      normalizedGoogleEmail &&
      normalizedUserEmail !== normalizedGoogleEmail,
  );

  const hasPlanAutoRenewingSub = Boolean(
    plan &&
      plan.isPremium === true &&
      plan.isPermanent !== true &&
      plan.origin !== 'GRANT' &&
      plan.grantType == null &&
      plan.autoRenewing === true,
  );
  const showSubscriptionWarning = hasPlanAutoRenewingSub || forceSubscriptionWarning;

  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !isSubmitting });
  }, [isSubmitting, navigation]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isSubmittingRef.current) {
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, []);

  const handleOpenGooglePlaySubscriptions = async () => {
    try {
      await openManageSubscriptions();
    } catch {
      setInfoDialog({
        title: t('deleteAccount.playStoreDialogTitle'),
        message: t('deleteAccount.playStoreDialogError'),
        tone: 'error',
      });
    }
  };

  const handleVerifyWithGoogle = async () => {
    if (isVerifyingGoogle || isSubmitting) return;
    setErrorMessage(null);
    setIsVerifyingGoogle(true);
    try {
      const result = await signInWithGoogle({ requireFreshAccountSelection: true });
      if (!result.success) {
        return;
      }
      setGoogleIdToken(result.idToken);
      setGoogleAccountEmail(result.email);
    } catch (error) {
      setErrorMessage(
        getTranslatedErrorMessage(error, 'deleteAccount.errors.googleVerifyFailed'),
      );
    } finally {
      setIsVerifyingGoogle(false);
    }
  };

  const handleRequestDeletionPress = () => {
    if (isSubmitting || isSubmittingRef.current) return;
    setErrorMessage(null);

    if (!hasSupportedAuthMethod) {
      setErrorMessage(t('deleteAccount.errors.unsupportedAuth'));
      return;
    }

    if (showSubscriptionWarning && !hasConfirmedSubscriptionWarning) {
      setErrorMessage(t('deleteAccount.errors.subscriptionConfirmRequired'));
      return;
    }

    if (requiresPassword && !password.trim()) {
      setErrorMessage(t('deleteAccount.errors.passwordRequired'));
      return;
    }

    if (requiresGoogleReauth && !googleIdToken) {
      setErrorMessage(t('deleteAccount.errors.googleVerifyRequired'));
      return;
    }

    if (hasGoogleEmailMismatch) {
      setErrorMessage(t('deleteAccount.googleMismatchSubmitError'));
      return;
    }

    if (!hasConfirmedDeletion) {
      setErrorMessage(t('deleteAccount.errors.finalConfirmRequired'));
      return;
    }

    setIsFinalConfirmDialogVisible(true);
  };

  const handleConfirmDelete = async () => {
    if (isSubmittingRef.current) return;
    setIsFinalConfirmDialogVisible(false);
    setErrorMessage(null);

    const payload: DeleteAccountRequest = {
      confirmActiveSubscriptionCancellationWarning: showSubscriptionWarning
        ? hasConfirmedSubscriptionWarning
        : false,
    };

    if (requiresPassword) {
      payload.password = password;
    } else if (requiresGoogleReauth && googleIdToken) {
      payload.googleIdToken = googleIdToken;
    } else {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      await deleteAccount(payload);
      // In caso di 200 ACCOUNT_DELETED, AppContext pulisce la sessione e riporta a WelcomeScreen.
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'SUBSCRIPTION_CONFIRMATION_REQUIRED' || error.status === 409) {
          setForceSubscriptionWarning(true);
          setHasConfirmedSubscriptionWarning(false);
          setErrorMessage(t('deleteAccount.errors.subscriptionConflictFallback'));
          return;
        }

        if (error.code === 'UNAUTHORIZED' || error.status === 401) {
          if (requiresGoogleReauth) {
            setGoogleIdToken(null);
            setGoogleAccountEmail(null);
          }
          setErrorMessage(
            requiresPassword
              ? t('deleteAccount.errors.passwordUnauthorized')
              : t('deleteAccount.errors.googleUnauthorized'),
          );
          return;
        }

        if (error.code === 'NETWORK_ERROR' || error.status === 0 || error.status >= 500) {
          setErrorMessage(t('deleteAccount.errors.networkOrServer'));
          return;
        }

        setErrorMessage(
          getTranslatedErrorMessage(error, 'deleteAccount.errors.genericFailed'),
        );
        return;
      }

      setErrorMessage(
        getTranslatedErrorMessage(error, 'deleteAccount.errors.genericFailed'),
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const isSubmitDisabled =
    isSubmitting ||
    isVerifyingGoogle ||
    !hasSupportedAuthMethod ||
    !hasConfirmedDeletion ||
    (showSubscriptionWarning && !hasConfirmedSubscriptionWarning) ||
    (requiresPassword && !password.trim()) ||
    (requiresGoogleReauth && !googleIdToken) ||
    hasGoogleEmailMismatch;

  return (
    <ScreenShell>
      <ScreenContextHeader
        label={t('deleteAccount.contextLabel')}
        onBack={() => {
          if (!isSubmittingRef.current) {
            navigation.goBack();
          }
        }}
      />

      <Text style={styles.eyebrow}>{t('deleteAccount.eyebrow')}</Text>
      <Text style={styles.title}>{t('deleteAccount.title')}</Text>
      <Text style={styles.subtitle}>
        {t('deleteAccount.subtitle')}
      </Text>

      {/* Card informativa sulle conseguenze */}
      <View style={styles.warningCard}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.dangerIconWrap}>
            <AlertTriangle size={20} color={colors.danger} strokeWidth={2.2} />
          </View>
          <View style={styles.cardHeaderText}>
            <Text style={styles.cardTitle}>{t('deleteAccount.warningTitle')}</Text>
            <Text style={styles.cardHint}>
              {t('deleteAccount.warningHint')}
            </Text>
          </View>
        </View>

        <View style={styles.bulletList}>
          <Text style={styles.bulletItem}>
            {t('deleteAccount.bulletAccount', {
              email: user?.email ?? t('deleteAccount.bulletAccountFallback'),
            })}
          </Text>
          <Text style={styles.bulletItem}>{t('deleteAccount.bulletVehicles')}</Text>
          <Text style={styles.bulletItem}>{t('deleteAccount.bulletMaintenances')}</Text>
          <Text style={styles.bulletItem}>{t('deleteAccount.bulletCosts')}</Text>
          <Text style={styles.bulletItem}>{t('deleteAccount.bulletAttachments')}</Text>
        </View>
      </View>

      {/* Avviso abbonamento Google Play attivo con rinnovo automatico */}
      {showSubscriptionWarning && (
        <View style={styles.subscriptionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.amberIconWrap}>
              <ShieldAlert size={20} color="#D97706" strokeWidth={2.2} />
            </View>
            <View style={styles.cardHeaderText}>
              <Text style={styles.subscriptionTitle}>{t('deleteAccount.subscriptionTitle')}</Text>
            </View>
          </View>

          <Text style={styles.subscriptionBody}>
            {t('deleteAccount.subscriptionBody')}
          </Text>

          <ActionButton
            title={t('deleteAccount.manageSubscriptionCta')}
            variant="secondary"
            icon={<ExternalLink size={15} color={colors.primary} strokeWidth={2.2} />}
            onPress={handleOpenGooglePlaySubscriptions}
            disabled={isSubmitting}
            fullWidth
            style={styles.manageSubButton}
          />

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: hasConfirmedSubscriptionWarning }}
            disabled={isSubmitting}
            onPress={() => {
              setHasConfirmedSubscriptionWarning((prev) => !prev);
              setErrorMessage(null);
            }}
            style={styles.checkboxRow}
          >
            {hasConfirmedSubscriptionWarning ? (
              <CheckSquare size={20} color={colors.primary} strokeWidth={2.2} />
            ) : (
              <Square size={20} color={colors.muted} strokeWidth={2} />
            )}
            <Text style={styles.checkboxLabel}>
              {t('deleteAccount.subscriptionCheckbox')}
            </Text>
          </Pressable>
        </View>
      )}

      {/* Card verifica identità */}
      <View style={styles.formCard}>
        <Text style={styles.sectionLabel}>{t('deleteAccount.identitySectionLabel')}</Text>

        {!hasSupportedAuthMethod ? (
          <View style={styles.errorBanner}>
            <AlertTriangle size={16} color={colors.danger} strokeWidth={2.2} />
            <Text style={styles.errorBannerText}>
              {t('deleteAccount.unsupportedAuthMethod')}
            </Text>
          </View>
        ) : requiresPassword ? (
          <>
            <Text style={styles.fieldHelper}>
              {t('deleteAccount.passwordHelper')}
            </Text>
            <TextInput
              label={t('deleteAccount.passwordLabel')}
              mode="outlined"
              value={password}
              onChangeText={(value) => {
                setPassword(value);
                if (errorMessage) setErrorMessage(null);
              }}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!isSubmitting}
              right={(
                <TextInput.Icon
                  accessibilityLabel={showPassword ? t('common.hidePassword') : t('common.showPassword')}
                  onPress={() => setShowPassword((prev) => !prev)}
                  icon={({ color, size }) => (
                    showPassword ? <EyeOff size={size} color={color} /> : <Eye size={size} color={color} />
                  )}
                />
              )}
              style={styles.input}
            />
          </>
        ) : (
          <>
            <Text style={styles.fieldHelper}>
              {t('deleteAccount.googleHelper')}
            </Text>

            {googleIdToken ? (
              <>
                <View style={styles.selectedGoogleAccountBox}>
                  <Text style={styles.selectedGoogleAccountText}>
                    {googleAccountEmail
                      ? t('deleteAccount.googleSelectedAccount', { email: googleAccountEmail })
                      : t('deleteAccount.googleSelectedUnknown')}
                  </Text>
                </View>

                {hasGoogleEmailMismatch && (
                  <View style={styles.errorBanner}>
                    <AlertTriangle size={16} color={colors.danger} strokeWidth={2.2} />
                    <Text style={styles.errorBannerText}>
                      {t('deleteAccount.googleMismatchBanner', {
                        selectedEmail: googleAccountEmail,
                        userEmail: user?.email,
                      })}
                    </Text>
                  </View>
                )}

                <ActionButton
                  title={t('deleteAccount.changeGoogleAccount')}
                  variant="secondary"
                  loading={isVerifyingGoogle}
                  loadingTitle={t('deleteAccount.verifyingGoogle')}
                  disabled={isSubmitting || isVerifyingGoogle}
                  onPress={handleVerifyWithGoogle}
                  fullWidth
                  style={styles.googleButton}
                />
              </>
            ) : (
              <ActionButton
                title={t('deleteAccount.verifyWithGoogle')}
                variant="secondary"
                loading={isVerifyingGoogle}
                loadingTitle={t('deleteAccount.verifyingGoogle')}
                disabled={isSubmitting || isVerifyingGoogle}
                onPress={handleVerifyWithGoogle}
                fullWidth
                style={styles.googleButton}
              />
            )}
          </>
        )}

        {/* Conferma esplicita finale */}
        {hasSupportedAuthMethod && (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: hasConfirmedDeletion }}
            disabled={isSubmitting}
            onPress={() => {
              setHasConfirmedDeletion((prev) => !prev);
              setErrorMessage(null);
            }}
            style={styles.checkboxRow}
          >
            {hasConfirmedDeletion ? (
              <CheckSquare size={20} color={colors.danger} strokeWidth={2.2} />
            ) : (
              <Square size={20} color={colors.muted} strokeWidth={2} />
            )}
            <Text style={styles.checkboxLabel}>
              {t('deleteAccount.finalConfirmCheckbox')}
            </Text>
          </Pressable>
        )}

        {errorMessage && (
          <View style={styles.errorBanner}>
            <AlertTriangle size={16} color={colors.danger} strokeWidth={2.2} />
            <Text style={styles.errorBannerText}>{errorMessage}</Text>
          </View>
        )}

        <ActionButton
          title={t('deleteAccount.submitCta')}
          variant="danger"
          loading={isSubmitting}
          loadingTitle={t('deleteAccount.submitting')}
          disabled={isSubmitDisabled}
          icon={<Trash2 size={16} color={colors.white} strokeWidth={2.2} />}
          onPress={handleRequestDeletionPress}
          fullWidth
          style={styles.submitButton}
        />

        <ActionButton
          title={t('common.cancel')}
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => navigation.goBack()}
          fullWidth
          style={styles.cancelButton}
        />
      </View>

      {/* Dialog di conferma finale */}
      <AppDialog
        visible={isFinalConfirmDialogVisible}
        title={t('deleteAccount.finalDialogTitle')}
        message={t('deleteAccount.finalDialogMessage')}
        confirmLabel={t('deleteAccount.finalDialogConfirm')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        onDismiss={() => {
          if (!isSubmittingRef.current) {
            setIsFinalConfirmDialogVisible(false);
          }
        }}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
      />

      {/* Dialog informativo secondario */}
      <AppDialog
        visible={infoDialog !== null}
        title={infoDialog?.title ?? ''}
        message={infoDialog?.message ?? ''}
        tone={infoDialog?.tone ?? 'info'}
        onDismiss={() => setInfoDialog(null)}
      />
    </ScreenShell>
  );
};

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    eyebrow: {
      color: colors.danger,
      fontFamily: 'Manrope_800ExtraBold',
      fontSize: 10,
      marginTop: appSpacing.sm,
      letterSpacing: 0.8,
    },
    title: {
      ...appTypography.title,
      color: colors.text,
      fontFamily: 'Manrope_800ExtraBold',
      fontSize: 26,
      marginTop: 3,
    },
    subtitle: {
      ...appTypography.body,
      color: colors.muted,
      fontSize: 13.5,
      lineHeight: 20,
      marginTop: 4,
      marginBottom: appSpacing.lg,
    },
    warningCard: {
      backgroundColor: colors.card,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      borderColor: 'rgba(220, 38, 38, 0.35)',
      padding: appSpacing.md,
      marginBottom: appSpacing.md,
      ...appShadows.card,
    },
    subscriptionCard: {
      backgroundColor: colors.card,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      borderColor: 'rgba(245, 158, 11, 0.45)',
      padding: appSpacing.md,
      marginBottom: appSpacing.md,
      ...appShadows.card,
    },
    formCard: {
      backgroundColor: colors.card,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: appSpacing.md,
      marginBottom: appSpacing.xl,
      ...appShadows.card,
    },
    cardHeaderRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: appSpacing.sm,
    },
    cardHeaderText: {
      flex: 1,
    },
    dangerIconWrap: {
      width: 36,
      height: 36,
      borderRadius: appRadius.md,
      backgroundColor: 'rgba(220, 38, 38, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    amberIconWrap: {
      width: 36,
      height: 36,
      borderRadius: appRadius.md,
      backgroundColor: 'rgba(245, 158, 11, 0.14)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardTitle: {
      ...appTypography.cardTitle,
      color: colors.text,
      fontFamily: 'Manrope_700Bold',
      fontSize: 15,
    },
    cardHint: {
      ...appTypography.caption,
      color: colors.muted,
      fontSize: 12.5,
      lineHeight: 18,
      marginTop: 2,
    },
    bulletList: {
      marginTop: appSpacing.sm,
      paddingLeft: 4,
      gap: 4,
    },
    bulletItem: {
      ...appTypography.body,
      color: colors.text,
      fontSize: 13,
      lineHeight: 19,
    },
    subscriptionTitle: {
      ...appTypography.cardTitle,
      color: '#D97706',
      fontFamily: 'Manrope_700Bold',
      fontSize: 15,
      marginTop: 6,
    },
    subscriptionBody: {
      ...appTypography.body,
      color: colors.text,
      fontSize: 13,
      lineHeight: 19,
      marginTop: appSpacing.sm,
      marginBottom: appSpacing.sm,
    },
    manageSubButton: {
      marginBottom: appSpacing.sm,
    },
    sectionLabel: {
      ...appTypography.caption,
      color: colors.muted,
      fontFamily: 'Manrope_800ExtraBold',
      fontSize: 11,
      letterSpacing: 0.7,
      marginBottom: appSpacing.xs,
    },
    fieldHelper: {
      ...appTypography.caption,
      color: colors.muted,
      fontSize: 12.5,
      lineHeight: 18,
      marginBottom: appSpacing.sm,
    },
    input: {
      backgroundColor: colors.card,
      marginBottom: appSpacing.sm,
    },
    googleButton: {
      marginBottom: appSpacing.sm,
    },
    selectedGoogleAccountBox: {
      backgroundColor: colors.background,
      borderRadius: appRadius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: appSpacing.sm,
      paddingHorizontal: appSpacing.md,
      marginBottom: appSpacing.sm,
    },
    selectedGoogleAccountText: {
      ...appTypography.body,
      color: colors.text,
      fontFamily: 'Manrope_600SemiBold',
      fontSize: 13,
    },
    checkboxRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: appSpacing.sm,
      paddingVertical: appSpacing.xs,
      marginTop: appSpacing.xs,
    },
    checkboxLabel: {
      ...appTypography.caption,
      flex: 1,
      color: colors.text,
      fontSize: 12.5,
      lineHeight: 18,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: appSpacing.xs,
      backgroundColor: 'rgba(220, 38, 38, 0.1)',
      borderRadius: appRadius.md,
      borderWidth: 1,
      borderColor: 'rgba(220, 38, 38, 0.35)',
      padding: appSpacing.sm,
      marginTop: appSpacing.sm,
    },
    errorBannerText: {
      ...appTypography.caption,
      flex: 1,
      color: colors.danger,
      fontFamily: 'Manrope_600SemiBold',
      fontSize: 12.5,
      lineHeight: 17,
    },
    submitButton: {
      marginTop: appSpacing.md,
    },
    cancelButton: {
      marginTop: appSpacing.sm,
    },
  });
