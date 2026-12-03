import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CarFront,
  CheckCircle2,
  Crown,
  FileDown,
  Paperclip,
  RotateCcw,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react-native';
import { ActionButton } from './ActionButton';
import { useApp } from '../../store/AppContext';
import { useBilling } from '../../hooks/useBilling';
import { AppColors, appRadius, appShadows, appSpacing, appTypography } from '../../theme/theme';
import { useAppColors } from '../../theme/ThemeContext';

export type PremiumModalProps = {
  visible: boolean;
  onClose: () => void;
};

export const PremiumModal: React.FC<PremiumModalProps> = ({ visible, onClose }) => {
  const { t } = useTranslation();
  const { plan } = useApp();
  const colors = useAppColors();
  const styles = createStyles(colors);

  const {
    displayPrice,
    isPriceAvailable,
    isPriceLoading,
    priceError,
    isPurchasing,
    isVerifying,
    isRestoring,
    billingError,
    buySubscription,
    restorePurchases,
    retryVerification,
    clearError,
    refreshProductPrice,
  } = useBilling();

  const [restoreSuccess, setRestoreSuccess] = useState(false);

  // Ricarica i dettagli prezzo all'apertura del modal se necessario
  useEffect(() => {
    if (visible) {
      clearError();
      setRestoreSuccess(false);
      void refreshProductPrice();
    }
  }, [visible, clearError, refreshProductPrice]);

  // Chiusura automatica quando l'abbonamento viene verificato con successo
  useEffect(() => {
    if (visible && plan?.isPremium) {
      onClose();
    }
  }, [visible, plan?.isPremium, onClose]);

  const handleBuy = async () => {
    if (isPurchasing || isVerifying || isRestoring) return;
    clearError();
    await buySubscription();
  };

  const handleRestore = async () => {
    if (isPurchasing || isVerifying || isRestoring) return;
    clearError();
    const success = await restorePurchases();
    if (success) {
      setRestoreSuccess(true);
    }
  };

  const isBusy = isPurchasing || isVerifying || isRestoring;

  return (
    <Modal
      animationType="fade"
      transparent
      visible={visible}
      onRequestClose={isBusy ? undefined : onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.closeWindow')}
          onPress={isBusy ? undefined : onClose}
          style={StyleSheet.absoluteFill}
        />

        <View
          accessibilityRole="alert"
          accessibilityViewIsModal={true}
          style={styles.card}
        >
          {/* Pulsante di chiusura (X) in alto a destra */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            onPress={isBusy ? undefined : onClose}
            disabled={isBusy}
            hitSlop={12}
            style={styles.closeButton}
          >
            <X size={20} color={colors.muted} />
          </Pressable>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            bounces={false}
          >
            {/* Intestazione con Corona dorata */}
            <View style={styles.header}>
              <View style={styles.crownWrap}>
                <Crown size={22} color="#F59E0B" strokeWidth={2.4} />
              </View>
              <Text style={styles.title}>{t('premiumModal.title')}</Text>
              <Text style={styles.subtitle}>
                {t('premiumModal.subtitle')}
              </Text>
            </View>

            {/* Banner Errore / Feedback */}
            {billingError ? (
              <View style={styles.errorBanner}>
                <AlertCircle size={18} color={colors.dangerStrong} style={styles.errorIcon} />
                <View style={styles.errorCopy}>
                  <Text style={styles.errorTitle}>{t('premiumModal.warningTitle')}</Text>
                  <Text style={styles.errorMessage}>{billingError.message}</Text>
                  {billingError.isRetryable ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void retryVerification()}
                      style={styles.retryButton}
                    >
                      <Text style={styles.retryButtonText}>{t('premiumModal.retryVerification')}</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}

            {restoreSuccess ? (
              <View style={styles.successBanner}>
                <CheckCircle2 size={18} color="#059669" style={styles.errorIcon} />
                <View style={styles.errorCopy}>
                  <Text style={styles.successTitle}>{t('premiumModal.restoreSuccessTitle')}</Text>
                  <Text style={styles.successMessage}>
                    {t('premiumModal.restoreSuccessMessage')}
                  </Text>
                </View>
              </View>
            ) : null}

            {/* Elenco Vantaggi (5 caratteristiche chiave) */}
            <View style={styles.featuresList}>
              <View style={styles.featureItem}>
                <View style={styles.featureIconWrap}>
                  <CarFront size={15} color="#F59E0B" strokeWidth={2.2} />
                </View>
                <View style={styles.featureContent}>
                  <Text style={styles.featureTitle}>{t('premiumModal.features.unlimitedVehiclesTitle')}</Text>
                  <Text style={styles.featureDesc}>
                    {t('premiumModal.features.unlimitedVehiclesDesc')}
                  </Text>
                </View>
              </View>

              <View style={styles.featureItem}>
                <View style={styles.featureIconWrap}>
                  <Wrench size={15} color="#F59E0B" strokeWidth={2.2} />
                </View>
                <View style={styles.featureContent}>
                  <Text style={styles.featureTitle}>{t('premiumModal.features.unlimitedMaintenanceTitle')}</Text>
                  <Text style={styles.featureDesc}>
                    {t('premiumModal.features.unlimitedMaintenanceDesc')}
                  </Text>
                </View>
              </View>

              <View style={styles.featureItem}>
                <View style={styles.featureIconWrap}>
                  <Paperclip size={15} color="#F59E0B" strokeWidth={2.2} />
                </View>
                <View style={styles.featureContent}>
                  <Text style={styles.featureTitle}>{t('premiumModal.features.attachmentsTitle')}</Text>
                  <Text style={styles.featureDesc}>
                    {t('premiumModal.features.attachmentsDesc')}
                  </Text>
                </View>
              </View>

              <View style={styles.featureItem}>
                <View style={styles.featureIconWrap}>
                  <FileDown size={15} color="#F59E0B" strokeWidth={2.2} />
                </View>
                <View style={styles.featureContent}>
                  <Text style={styles.featureTitle}>{t('premiumModal.features.pdfExportTitle')}</Text>
                  <Text style={styles.featureDesc}>
                    {t('premiumModal.features.pdfExportDesc')}
                  </Text>
                </View>
              </View>

              <View style={styles.featureItem}>
                <View style={styles.featureIconWrap}>
                  <Sparkles size={15} color="#F59E0B" strokeWidth={2.2} />
                </View>
                <View style={styles.featureContent}>
                  <Text style={styles.featureTitle}>{t('premiumModal.features.noAdsTitle')}</Text>
                  <Text style={styles.featureDesc}>
                    {t('premiumModal.features.noAdsDesc')}
                  </Text>
                </View>
              </View>
            </View>

            {/* Box Prezzo Dinamico Google Play */}
            <View style={styles.priceContainer}>
              {isPriceLoading ? (
                <View style={styles.priceLoadingRow}>
                  <ActivityIndicator size="small" color="#D97706" />
                  <Text style={styles.priceLoadingText}>{t('premiumModal.priceLoading')}</Text>
                </View>
              ) : isPriceAvailable && displayPrice ? (
                <View style={styles.priceAvailableWrap}>
                  <Text style={styles.priceHighlight}>
                    {t('premiumModal.pricePerMonth', { price: displayPrice })}
                  </Text>
                  <Text style={styles.priceSubtext}>
                    {t('premiumModal.subscriptionSubtext')}
                  </Text>
                </View>
              ) : (
                <View style={styles.priceUnavailableWrap}>
                  <Text style={styles.priceUnavailableText}>
                    {priceError || t('premiumModal.priceUnavailableFallback')}
                  </Text>
                  <Text style={styles.priceSubtext}>
                    {t('premiumModal.priceUnavailableHint')}
                  </Text>
                </View>
              )}
            </View>

            {/* CTA Principale */}
            <View style={styles.actionBlock}>
              <ActionButton
                title={
                  isPurchasing
                    ? t('premiumModal.ctaOpeningStore')
                    : isVerifying
                      ? t('premiumModal.ctaVerifying')
                      : t('premiumModal.ctaUpgrade')
                }
                variant="primary"
                loading={isPurchasing || isVerifying}
                disabled={isBusy || (!isPriceAvailable && !isPriceLoading)}
                icon={<Crown size={16} color={colors.white} strokeWidth={2.4} />}
                onPress={handleBuy}
                fullWidth
              />

              {/* Ripristino Acquisti Discreto */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('premiumModal.restoreAccessibility')}
                onPress={handleRestore}
                disabled={isBusy}
                hitSlop={8}
                style={({ pressed }) => [styles.restoreButton, pressed && styles.restoreButtonPressed]}
              >
                {isRestoring ? (
                  <View style={styles.restoreRow}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.restoreText}>{t('premiumModal.restoring')}</Text>
                  </View>
                ) : (
                  <View style={styles.restoreRow}>
                    <RotateCcw size={13} color={colors.muted} strokeWidth={2.2} />
                    <Text style={styles.restoreText}>{t('premiumModal.restorePrompt')}</Text>
                  </View>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 16,
    },
    card: {
      width: '100%',
      maxWidth: 440,
      maxHeight: '94%',
      backgroundColor: colors.card,
      borderRadius: appRadius.xl,
      borderWidth: 1.5,
      borderColor: 'rgba(245, 158, 11, 0.45)',
      overflow: 'hidden',
      position: 'relative',
      ...appShadows.card,
    },
    closeButton: {
      position: 'absolute',
      top: 12,
      right: 12,
      zIndex: 10,
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    scrollContent: {
      paddingHorizontal: 16,
      paddingTop: 16,
      paddingBottom: 12,
    },
    header: {
      alignItems: 'center',
      marginBottom: 10,
      paddingTop: 0,
    },
    crownWrap: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: 'rgba(245, 158, 11, 0.14)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 8,
      borderWidth: 1,
      borderColor: 'rgba(245, 158, 11, 0.3)',
    },
    title: {
      ...appTypography.heading,
      fontSize: 17.5,
      lineHeight: 22,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      color: colors.text,
      textAlign: 'center',
      letterSpacing: -0.2,
    },
    subtitle: {
      ...appTypography.caption,
      fontSize: 12.5,
      color: colors.muted,
      textAlign: 'center',
      marginTop: 2,
      lineHeight: 16,
    },
    errorBanner: {
      flexDirection: 'row',
      backgroundColor: 'rgba(239, 68, 68, 0.1)',
      borderColor: 'rgba(239, 68, 68, 0.3)',
      borderWidth: 1,
      borderRadius: appRadius.md,
      padding: appSpacing.sm,
      marginBottom: appSpacing.sm,
    },
    successBanner: {
      flexDirection: 'row',
      backgroundColor: 'rgba(16, 185, 129, 0.1)',
      borderColor: 'rgba(16, 185, 129, 0.3)',
      borderWidth: 1,
      borderRadius: appRadius.md,
      padding: appSpacing.sm,
      marginBottom: appSpacing.sm,
    },
    errorIcon: {
      marginRight: appSpacing.xs,
      marginTop: 2,
    },
    errorCopy: {
      flex: 1,
    },
    errorTitle: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.dangerStrong,
      fontFamily: 'Manrope_700Bold',
    },
    errorMessage: {
      fontSize: 12,
      color: colors.text,
      lineHeight: 16,
      marginTop: 2,
    },
    retryButton: {
      marginTop: 4,
      alignSelf: 'flex-start',
    },
    retryButtonText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.dangerStrong,
      textDecorationLine: 'underline',
    },
    successTitle: {
      fontSize: 12.5,
      fontWeight: '700',
      color: '#059669',
      fontFamily: 'Manrope_700Bold',
    },
    successMessage: {
      fontSize: 12,
      color: colors.text,
      lineHeight: 16,
      marginTop: 2,
    },
    featuresList: {
      gap: 8,
      marginVertical: 2,
    },
    featureItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: appSpacing.sm,
    },
    featureIconWrap: {
      width: 28,
      height: 28,
      borderRadius: appRadius.sm,
      backgroundColor: 'rgba(245, 158, 11, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    featureContent: {
      flex: 1,
    },
    featureTitle: {
      ...appTypography.body,
      fontSize: 13,
      fontWeight: '700',
      fontFamily: 'Manrope_700Bold',
      color: colors.text,
    },
    featureDesc: {
      ...appTypography.caption,
      fontSize: 11.5,
      color: colors.muted,
      lineHeight: 15,
      marginTop: 0,
    },
    priceContainer: {
      backgroundColor: 'rgba(245, 158, 11, 0.08)',
      borderRadius: appRadius.md,
      borderWidth: 1,
      borderColor: 'rgba(245, 158, 11, 0.25)',
      paddingVertical: 10,
      paddingHorizontal: appSpacing.md,
      marginVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    priceLoadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: appSpacing.xs,
    },
    priceLoadingText: {
      ...appTypography.caption,
      fontSize: 12,
      color: '#D97706',
    },
    priceAvailableWrap: {
      alignItems: 'center',
    },
    priceHighlight: {
      ...appTypography.title,
      fontSize: 19,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      color: '#D97706',
      letterSpacing: -0.2,
    },
    priceSubtext: {
      ...appTypography.caption,
      fontSize: 11,
      color: colors.muted,
      marginTop: 2,
      textAlign: 'center',
    },
    priceUnavailableWrap: {
      alignItems: 'center',
    },
    priceUnavailableText: {
      ...appTypography.caption,
      fontSize: 12,
      color: colors.muted,
      textAlign: 'center',
    },
    actionBlock: {
      gap: 4,
      marginTop: 0,
    },
    restoreButton: {
      paddingVertical: 4,
      alignItems: 'center',
      justifyContent: 'center',
    },
    restoreButtonPressed: {
      opacity: 0.7,
    },
    restoreRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    restoreText: {
      ...appTypography.caption,
      fontSize: 12,
      color: colors.muted,
      fontFamily: 'Manrope_500Medium',
    },
  });
