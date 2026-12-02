import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  UIManager,
  View,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import {
  Calendar,
  CarFront,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Crown,
  ExternalLink,
  FileDown,
  Info,
  LogOut,
  Moon,
  Paperclip,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react-native';
import { ScreenShell } from '../../components/common/ScreenShell';
import { ActionButton } from '../../components/common/ActionButton';
import { AppDialog } from '../../components/common/AppDialog';
import { useApp } from '../../store/AppContext';
import { useBilling } from '../../hooks/useBilling';
import { openAdPrivacyOptionsForm, useAdsServiceState } from '../../services/adsService';
import { SubscriptionStatus } from '../../types';
import { AppColors, appRadius, appShadows, appSpacing, appTypography } from '../../theme/theme';
import { useAppColors, useThemePreference } from '../../theme/ThemeContext';

type Props = NativeStackScreenProps<any>;

// Abilita le animazioni di layout native su Android se supportate
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export const ProfileScreen: React.FC<Props> = ({ navigation }) => {
  const { user, logout, plan, refreshPlan, openPremiumModal } = useApp();
  const colors = useAppColors();
  const styles = createStyles(colors);
  const { isDarkMode, setDarkMode } = useThemePreference();

  const [isLogoutDialogVisible, setIsLogoutDialogVisible] = useState(false);
  const [isPlanExpanded, setIsPlanExpanded] = useState(false);
  const adsState = useAdsServiceState();

  // Hook unificato Google Play Billing
  const {
    displayPrice,
    isPriceAvailable,
    isPriceLoading,
    isPurchasing,
    isVerifying,
    isSyncing,
    billingError,
    buySubscription,
    syncActivePurchasesSilently,
    retryVerification,
    openManageSubscriptions,
    clearError,
  } = useBilling();

  // Sincronizza silenziosamente gli acquisti Google Play quando il Profilo entra in primo piano
  // e reimposta la sezione del piano nello stato iniziale chiuso ad ogni ingresso
  useFocusEffect(
    useCallback(() => {
      setIsPlanExpanded(false);
      void syncActivePurchasesSilently();
    }, [syncActivePurchasesSilently]),
  );

  const togglePlanExpanded = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setIsPlanExpanded((prev) => !prev);
  };

  const handleLogout = () => {
    setIsLogoutDialogVisible(false);
    void logout();
  };

  const handleBuySubscription = async () => {
    clearError();
    await buySubscription();
  };

  const handleDiscoverPremium = () => {
    clearError();
    openPremiumModal();
  };

  const handleManageSubscriptions = async () => {
    try {
      await openManageSubscriptions();
    } catch (err) {
      console.warn('[ProfileScreen] Errore apertura gestione abbonamenti:', err);
    }
  };

  const userInitial = user?.name?.trim() ? user.name.trim().charAt(0).toUpperCase() : null;

  // Riconoscimento rigoroso del tipo di account e piano
  const isPermanentGrant = Boolean(
    plan && (plan.isPermanent || plan.origin === 'GRANT' || plan.grantType != null),
  );
  const isPremiumActive = Boolean(plan?.isPremium);
  const isPlanDetermining = plan === null || (isSyncing && !plan?.isPremium && !isPermanentGrant);

  // Etichetta del badge utente in intestazione
  const planBadgeLabel = !isPlanDetermining && plan
    ? isPermanentGrant
      ? plan.grantType === 'DEVELOPER'
        ? 'Developer'
        : plan.grantType === 'TESTER'
          ? 'Tester'
          : plan.grantType === 'COLLABORATOR'
            ? 'Collaborator'
            : 'Premium'
      : plan.isPremium
        ? 'Premium'
        : 'Free'
    : 'Caricamento...';

  // Formattazione prezzo mensile dinamico Google Play
  const formattedMonthlyPrice = isPriceLoading
    ? 'Caricamento prezzo...'
    : displayPrice
      ? `${displayPrice} / mese`
      : 'Prezzo non disponibile';

  // Formattazione data di rinnovo / scadenza
  const formatIsoDate = (isoString: string | null | undefined): string | null => {
    if (!isoString) return null;
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return null;
      return d.toLocaleDateString('it-IT', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return null;
    }
  };

  // Localizzazione dello stato abbonamento Google Play
  const formatSubscriptionStatus = (status: SubscriptionStatus | null | undefined): string => {
    switch (status) {
      case 'ACTIVE':
        return 'Attivo';
      case 'IN_GRACE_PERIOD':
        return 'In periodo di grazia';
      case 'ON_HOLD':
        return 'In sospeso';
      case 'PAUSED':
        return 'In pausa';
      case 'CANCELED':
        return 'Annullato (attivo fino a scadenza)';
      case 'EXPIRED':
        return 'Scaduto';
      default:
        return 'Attivo';
    }
  };

  const grantTitle =
    plan?.grantType === 'DEVELOPER'
      ? 'Account Developer Abilitato'
      : plan?.grantType === 'TESTER'
        ? 'Account Tester Abilitato'
        : plan?.grantType === 'COLLABORATOR'
          ? 'Collaboratore MyGarage'
          : 'MyGarage Premium Permanente';

  return (
    <ScreenShell>
      {/* Intestazione del profilo */}
      <View style={styles.headerBlock}>
        <Text style={styles.eyebrow}>IL MIO GARAGE</Text>
        <Text style={styles.title}>Profilo</Text>
        <Text style={styles.subtitle}>
          Gestisci il tuo account, le preferenze dell'app e la sessione.
        </Text>
      </View>

      {/* Card Account Utente */}
      <View style={styles.userCard}>
        <View style={styles.avatarWrap}>
          {userInitial ? (
            <Text style={styles.avatarInitial}>{userInitial}</Text>
          ) : (
            <UserRound size={24} color={colors.primary} strokeWidth={2} />
          )}
        </View>

        <View style={styles.userInfo}>
          <View style={styles.nameRow}>
            <Text style={styles.userName} numberOfLines={1}>
              {user?.name ?? 'Utente'}
            </Text>
            <View style={[styles.statusBadge, isPremiumActive ? styles.premiumBadge : styles.freeBadge]}>
              <Text style={[styles.statusBadgeText, isPremiumActive ? styles.premiumBadgeText : styles.freeBadgeText]}>
                {planBadgeLabel}
              </Text>
            </View>
          </View>
          <Text style={styles.userEmail} numberOfLines={1}>
            {user?.email ?? 'email@example.com'}
          </Text>
        </View>
      </View>

      {/* Sezione Piano & Vantaggi */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionTitle}>IL TUO PIANO</Text>

        {isPlanDetermining ? (
          /* Stato di caricamento iniziale del piano dal backend / verifica store in corso */
          <View style={styles.planLoadingCard}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.planLoadingText}>Caricamento informazioni piano...</Text>
          </View>
        ) : (
          /* Card a fisarmonica espandibile per tutti i tipi di piano (Free e Premium) */
          <View
            style={[
              styles.planAccordionCard,
              isPermanentGrant
                ? styles.planAccordionCardPermanent
                : isPremiumActive
                  ? styles.planAccordionCardPremium
                  : styles.planAccordionCardFree,
            ]}
          >
            {/* Intestazione sempre visibile e cliccabile */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isPlanExpanded ? 'Comprimi dettagli piano' : 'Espandi dettagli piano'}
              accessibilityState={{ expanded: isPlanExpanded }}
              onPress={togglePlanExpanded}
              style={({ pressed }) => [
                styles.accordionHeader,
                pressed && styles.accordionHeaderPressed,
              ]}
            >
              <View
                style={[
                  styles.accordionIconWrap,
                  isPermanentGrant
                    ? styles.shieldIconWrap
                    : isPremiumActive
                      ? styles.crownIconWrap
                      : styles.freeIconWrap,
                ]}
              >
                {isPermanentGrant ? (
                  <ShieldCheck size={22} color="#10B981" strokeWidth={2.2} />
                ) : isPremiumActive ? (
                  <Crown size={22} color="#F59E0B" strokeWidth={2.2} />
                ) : (
                  <Sparkles size={20} color="#F59E0B" strokeWidth={2.2} />
                )}
              </View>

              <View style={styles.accordionTitleWrap}>
                <View style={styles.accordionHeaderTopRow}>
                  <Text style={styles.accordionHeaderTitle}>Il tuo piano</Text>
                  <View style={[styles.statusBadge, isPremiumActive ? styles.premiumBadge : styles.freeBadge]}>
                    <Text style={[styles.statusBadgeText, isPremiumActive ? styles.premiumBadgeText : styles.freeBadgeText]}>
                      {planBadgeLabel}
                    </Text>
                  </View>
                  {isPremiumActive && !isPermanentGrant && plan?.subscriptionStatus && (
                    <View style={styles.statusPill}>
                      <Text style={styles.statusPillText}>
                        {formatSubscriptionStatus(plan.subscriptionStatus)}
                      </Text>
                    </View>
                  )}
                </View>

                <Text style={styles.accordionHeaderSubtitle} numberOfLines={1}>
                  {isPermanentGrant
                    ? 'Vantaggi Premium attivi a tempo indeterminato'
                    : isPremiumActive
                      ? 'Tutti i vantaggi Premium sono attivi'
                      : 'Piano base gratuito con funzionalità essenziali'}
                </Text>
              </View>

              <View style={styles.chevronWrap}>
                {isPlanExpanded ? (
                  <ChevronUp size={20} color={colors.muted} strokeWidth={2.2} />
                ) : (
                  <ChevronDown size={20} color={colors.muted} strokeWidth={2.2} />
                )}
              </View>
            </Pressable>

            {/* Contenuto dettagliato visibile solo quando espanso */}
            {isPlanExpanded && (
              <View style={styles.accordionBody}>
                <View style={styles.accordionDivider} />

                {isPermanentGrant ? (
                  /* 1. UTENTE CON GRANT GRATUITO PERMANENTE (Developer / Tester / Collaborator) */
                  <>
                    <View style={styles.grantTitleRow}>
                      <Text style={styles.premiumActiveTitle}>{grantTitle}</Text>
                      <View style={styles.permanentBadge}>
                        <Text style={styles.permanentBadgeText}>Gratuito permanente</Text>
                      </View>
                    </View>
                    <Text style={styles.premiumActiveSubtitle}>
                      Accesso completo e illimitato permanente a tutte le funzionalità.
                    </Text>

                    <Text style={styles.permanentGrantNotice}>
                      Questo account dispone di un grant speciale permanente. Non sono richieste sottoscrizioni né rinnovi di pagamento.
                    </Text>

                    <View style={styles.featureListActive}>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.success} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Veicoli illimitati gestibili nel garage</Text>
                      </View>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.success} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Allegati illimitati PDF e JPEG alle manutenzioni</Text>
                      </View>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.success} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Esportazione completa dello storico in formato PDF</Text>
                      </View>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.success} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Esperienza fluida e senza annunci pubblicitari</Text>
                      </View>
                    </View>
                  </>
                ) : isPremiumActive ? (
                  /* 2. UTENTE PREMIUM CON ABBONAMENTO GOOGLE PLAY */
                  <>
                    <View style={styles.premiumExpandedHeader}>
                      <Text style={styles.premiumActiveTitle}>MyGarage Premium Attivo</Text>
                      <Text style={styles.premiumActiveSubtitle}>
                        Abbonamento Google Play attivo e sincronizzato.
                      </Text>
                    </View>

                    {/* Box dettagli abbonamento Google Play */}
                    <View style={styles.subscriptionDetailsBox}>
                      <View style={styles.subscriptionDetailRow}>
                        <Text style={styles.subscriptionDetailLabel}>Stato abbonamento:</Text>
                        <View style={styles.statusPill}>
                          <Text style={styles.statusPillText}>
                            {formatSubscriptionStatus(plan.subscriptionStatus)}
                          </Text>
                        </View>
                      </View>

                      {plan.expiresAt && (
                        <View style={styles.subscriptionDetailRow}>
                          <Text style={styles.subscriptionDetailLabel}>
                            {plan.autoRenewing ? 'Prossimo rinnovo:' : 'Scadenza abbonamento:'}
                          </Text>
                          <View style={styles.dateRow}>
                            <Calendar size={13} color={colors.text} strokeWidth={2} />
                            <Text style={styles.subscriptionDetailValue}>
                              {formatIsoDate(plan.expiresAt)}
                            </Text>
                          </View>
                        </View>
                      )}

                      <View style={styles.subscriptionDetailRow}>
                        <Text style={styles.subscriptionDetailLabel}>Costo del piano:</Text>
                        <Text style={styles.subscriptionDetailValue}>{formattedMonthlyPrice}</Text>
                      </View>
                    </View>

                    {/* Elenco vantaggi sbloccati */}
                    <View style={styles.featureListActive}>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.success} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Veicoli illimitati gestibili nel garage</Text>
                      </View>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.success} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Allegati illimitati PDF e JPEG alle manutenzioni</Text>
                      </View>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.success} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Esportazione completa dello storico in PDF</Text>
                      </View>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.success} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Esperienza fluida e senza pubblicità</Text>
                      </View>
                    </View>

                    {/* Pulsanti azioni abbonamento */}
                    <View style={styles.planCardActions}>
                      <ActionButton
                        title="Gestisci abbonamento"
                        variant="secondary"
                        icon={<ExternalLink size={16} color={colors.primary} strokeWidth={2.2} />}
                        onPress={handleManageSubscriptions}
                        fullWidth
                      />
                    </View>
                  </>
                ) : (
                  /* 3. UTENTE FREE - DETTAGLI E PROMOZIONE PREMIUM */
                  <>
                    <View style={styles.freeExpandedHeader}>
                      <Text style={styles.compactPromoEyebrow}>PIANO ATTUALE: FREE</Text>
                      <Text style={styles.compactPromoTitle}>MyGarage Premium</Text>
                      <Text style={styles.compactPromoSubtitle}>
                        Sblocca tutte le funzionalità di MyGarage senza limiti.
                      </Text>
                    </View>

                    {/* Elenco vantaggi Premium sbloccabili */}
                    <View style={styles.featureListActive}>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.primary} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Veicoli illimitati gestibili nel garage</Text>
                      </View>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.primary} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Allegati illimitati PDF e JPEG alle manutenzioni</Text>
                      </View>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.primary} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Esportazione completa dello storico in PDF</Text>
                      </View>
                      <View style={styles.featureItem}>
                        <CheckCircle2 size={15} color={colors.primary} strokeWidth={2.4} />
                        <Text style={styles.featureItemText}>Esperienza fluida e senza pubblicità</Text>
                      </View>
                    </View>

                    {/* Pulsanti Azione per Utente Free */}
                    <View style={styles.planCardActions}>
                      <ActionButton
                        title="Scopri Premium"
                        variant="primary"
                        icon={<Crown size={16} color={colors.white} strokeWidth={2.4} />}
                        onPress={handleDiscoverPremium}
                        fullWidth
                      />
                    </View>
                  </>
                )}
              </View>
            )}
          </View>
        )}
      </View>

      {/* Sezione Impostazioni */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionTitle}>IMPOSTAZIONI</Text>

        <View style={styles.settingsCard}>
          {/* Riga: Modifica dati personali */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Modifica dati personali"
            onPress={() => navigation.navigate('ProfileEdit')}
            style={({ pressed }) => [styles.settingRow, pressed && styles.settingRowPressed]}
          >
            <View style={styles.settingIconWrap}>
              <UserRound size={18} color={colors.primary} strokeWidth={2} />
            </View>

            <View style={styles.settingContent}>
              <Text style={styles.settingLabel}>Dati personali</Text>
              <Text style={styles.settingHint}>Modifica nome ed email</Text>
            </View>

            <ChevronRight size={18} color={colors.muted} />
          </Pressable>

          <View style={styles.rowDivider} />

          {/* Riga: Tema scuro */}
          <View style={styles.settingRow}>
            <View style={styles.settingIconWrap}>
              <Moon size={18} color={colors.primary} strokeWidth={2} />
            </View>

            <View style={styles.settingContent}>
              <Text style={styles.settingLabel}>Tema scuro</Text>
              <Text style={styles.settingHint}>Riduci la luminosità dell'interfaccia</Text>
            </View>

            <Switch
              accessibilityLabel="Attiva o disattiva tema scuro"
              value={isDarkMode}
              onValueChange={setDarkMode}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.white}
            />
          </View>

          {adsState.privacyOptionsRequired && !isPremiumActive && (
            <>
              <View style={styles.rowDivider} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Preferenze privacy annunci"
                onPress={() => {
                  void openAdPrivacyOptionsForm();
                }}
                style={({ pressed }) => [styles.settingRow, pressed && styles.settingRowPressed]}
              >
                <View style={styles.settingIconWrap}>
                  <ShieldCheck size={18} color={colors.primary} strokeWidth={2} />
                </View>

                <View style={styles.settingContent}>
                  <Text style={styles.settingLabel}>Preferenze privacy annunci</Text>
                  <Text style={styles.settingHint}>Gestisci il consenso per la pubblicità</Text>
                </View>

                <ChevronRight size={18} color={colors.muted} />
              </Pressable>
            </>
          )}

          <View style={styles.rowDivider} />

          {/* Riga: Elimina account */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Elimina account"
            onPress={() => navigation.navigate('DeleteAccount')}
            style={({ pressed }) => [styles.settingRow, pressed && styles.settingRowPressed]}
          >
            <View style={[styles.settingIconWrap, { backgroundColor: 'rgba(220, 38, 38, 0.12)' }]}>
              <Trash2 size={18} color={colors.danger} strokeWidth={2} />
            </View>

            <View style={styles.settingContent}>
              <Text style={[styles.settingLabel, { color: colors.danger }]}>Elimina account</Text>
              <Text style={styles.settingHint}>Rimuovi definitivamente account e dati</Text>
            </View>

            <ChevronRight size={18} color={colors.muted} />
          </Pressable>
        </View>
      </View>

      {/* Sezione Informazioni Applicazione */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionTitle}>INFORMAZIONI</Text>

        <View style={styles.settingsCard}>
          <View style={styles.settingRow}>
            <View style={styles.settingIconWrap}>
              <Info size={18} color={colors.primary} strokeWidth={2} />
            </View>

            <View style={styles.settingContent}>
              <Text style={styles.settingLabel}>Versione app</Text>
              <Text style={styles.settingHint}>Il Mio Garage per Android & iOS</Text>
            </View>

            <View style={styles.versionBadge}>
              <Text style={styles.versionBadgeText}>v1.0.0</Text>
            </View>
          </View>
        </View>
      </View>

      {/* Sezione Logout */}
      <View style={styles.logoutBlock}>
        <ActionButton
          title="Esci dall'account"
          variant="danger"
          icon={<LogOut size={16} color={colors.white} strokeWidth={2.4} />}
          onPress={() => setIsLogoutDialogVisible(true)}
        />
      </View>

      {/* Dialog di conferma logout */}
      <AppDialog
        visible={isLogoutDialogVisible}
        title="Vuoi uscire?"
        message="La sessione del tuo account verrà terminata. Per accedere nuovamente dovrai inserire le tue credenziali."
        confirmLabel="Esci"
        cancelLabel="Annulla"
        tone="danger"
        onDismiss={() => setIsLogoutDialogVisible(false)}
        onConfirm={handleLogout}
      />

      {/* Dialog di gestione errori Google Play Billing / retry verifica */}
      <AppDialog
        visible={Boolean(billingError)}
        title={billingError?.isRetryable ? 'Verifica in sospeso' : 'Google Play Billing'}
        message={billingError?.message ?? ''}
        confirmLabel={billingError?.isRetryable ? 'Riprova verifica' : 'Chiudi'}
        cancelLabel={billingError?.isRetryable ? 'Annulla' : undefined}
        tone={billingError?.isRetryable ? 'info' : 'error'}
        onDismiss={clearError}
        onConfirm={() => {
          if (billingError?.isRetryable) {
            void retryVerification();
          } else {
            clearError();
          }
        }}
        onCancel={clearError}
      />
    </ScreenShell>
  );
};

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    headerBlock: {
      marginBottom: appSpacing.md,
    },
    eyebrow: {
      ...appTypography.eyebrow,
      color: colors.primary,
      fontSize: 11,
      letterSpacing: 1.2,
      marginBottom: 2,
    },
    title: {
      ...appTypography.display,
      fontSize: 27,
      lineHeight: 33,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: -0.4,
    },
    subtitle: {
      ...appTypography.body,
      fontSize: 13,
      color: colors.muted,
      marginTop: 2,
      lineHeight: 18,
    },
    userCard: {
      backgroundColor: colors.card,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: appSpacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: appSpacing.md,
      ...appShadows.subtle,
    },
    avatarWrap: {
      width: 52,
      height: 52,
      borderRadius: appRadius.full,
      backgroundColor: colors.primarySoft,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: appSpacing.md,
    },
    avatarInitial: {
      fontSize: 22,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      color: colors.primary,
    },
    userInfo: {
      flex: 1,
      minWidth: 0,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: appSpacing.xs,
    },
    userName: {
      ...appTypography.title,
      fontSize: 17,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      color: colors.text,
      flex: 1,
    },
    userEmail: {
      ...appTypography.caption,
      color: colors.muted,
      marginTop: 2,
      fontSize: 12,
    },
    statusBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: appRadius.full,
    },
    statusBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      fontFamily: 'Manrope_700Bold',
    },
    freeBadge: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },
    freeBadgeText: {
      color: colors.muted,
    },
    premiumBadge: {
      backgroundColor: 'rgba(245, 158, 11, 0.15)',
      borderWidth: 1,
      borderColor: '#F59E0B',
    },
    premiumBadgeText: {
      color: '#D97706',
    },
    sectionBlock: {
      marginBottom: appSpacing.md,
    },
    sectionTitle: {
      ...appTypography.caption,
      fontWeight: '800',
      color: colors.muted,
      fontSize: 10,
      letterSpacing: 0.8,
      marginBottom: appSpacing.xs,
      marginLeft: 2,
    },
    settingsCard: {
      backgroundColor: colors.card,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: appSpacing.md,
      paddingVertical: 4,
      ...appShadows.subtle,
    },
    settingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: appSpacing.sm,
    },
    settingRowPressed: {
      backgroundColor: colors.primarySoft,
      marginHorizontal: -appSpacing.md,
      paddingHorizontal: appSpacing.md,
      borderRadius: appRadius.sm,
    },
    settingIconWrap: {
      width: 36,
      height: 36,
      borderRadius: appRadius.md,
      backgroundColor: colors.primarySoft,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: appSpacing.sm,
    },
    settingContent: {
      flex: 1,
      minWidth: 0,
      marginRight: appSpacing.sm,
    },
    settingLabel: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '700',
      fontFamily: 'Manrope_700Bold',
    },
    settingHint: {
      color: colors.muted,
      fontSize: 12,
      fontFamily: 'Manrope_500Medium',
      marginTop: 1,
    },
    rowDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginLeft: 48,
    },
    versionBadge: {
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: appRadius.full,
    },
    versionBadgeText: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: '700',
      fontFamily: 'Manrope_700Bold',
    },
    logoutBlock: {
      marginTop: appSpacing.md,
      marginBottom: appSpacing.xl,
    },

    /* Card di caricamento stato piano */
    planLoadingCard: {
      backgroundColor: colors.card,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: appSpacing.lg,
      alignItems: 'center',
      justifyContent: 'center',
      gap: appSpacing.sm,
      ...appShadows.subtle,
    },
    planLoadingText: {
      ...appTypography.caption,
      color: colors.muted,
      fontSize: 13,
    },

    /* Card fisarmonica espandibile per tutti i piani */
    planAccordionCard: {
      backgroundColor: colors.card,
      borderRadius: appRadius.lg,
      borderWidth: 1.5,
      overflow: 'hidden',
      ...appShadows.subtle,
    },
    planAccordionCardFree: {
      borderColor: 'rgba(245, 158, 11, 0.35)',
    },
    planAccordionCardPremium: {
      borderColor: 'rgba(245, 158, 11, 0.45)',
    },
    planAccordionCardPermanent: {
      borderColor: 'rgba(16, 185, 129, 0.45)',
    },
    accordionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: appSpacing.md,
      gap: appSpacing.sm,
    },
    accordionHeaderPressed: {
      backgroundColor: colors.primarySoft,
    },
    accordionIconWrap: {
      width: 42,
      height: 42,
      borderRadius: appRadius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    freeIconWrap: {
      backgroundColor: 'rgba(245, 158, 11, 0.12)',
    },
    accordionTitleWrap: {
      flex: 1,
      minWidth: 0,
    },
    accordionHeaderTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexWrap: 'wrap',
    },
    accordionHeaderTitle: {
      ...appTypography.heading,
      fontSize: 15,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      color: colors.text,
    },
    accordionHeaderSubtitle: {
      ...appTypography.caption,
      color: colors.muted,
      fontSize: 12,
      marginTop: 2,
    },
    chevronWrap: {
      width: 28,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 2,
    },
    accordionBody: {
      paddingHorizontal: appSpacing.md,
      paddingBottom: appSpacing.md,
    },
    accordionDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginBottom: appSpacing.sm,
    },
    premiumExpandedHeader: {
      marginBottom: appSpacing.xs,
    },
    freeExpandedHeader: {
      marginBottom: appSpacing.xs,
    },

    /* Card Piano Premium Attivo & Grant Permanente */
    premiumActiveCard: {
      backgroundColor: colors.card,
      borderRadius: appRadius.lg,
      borderWidth: 1.5,
      borderColor: 'rgba(245, 158, 11, 0.45)',
      padding: appSpacing.md,
      ...appShadows.subtle,
    },
    premiumActiveHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: appSpacing.sm,
      marginBottom: appSpacing.xs,
    },
    crownIconWrap: {
      width: 42,
      height: 42,
      borderRadius: appRadius.md,
      backgroundColor: 'rgba(245, 158, 11, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    shieldIconWrap: {
      width: 42,
      height: 42,
      borderRadius: appRadius.md,
      backgroundColor: 'rgba(16, 185, 129, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    premiumActiveTitleWrap: {
      flex: 1,
    },
    grantTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexWrap: 'wrap',
    },
    permanentBadge: {
      backgroundColor: 'rgba(16, 185, 129, 0.15)',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: appRadius.full,
      borderWidth: 1,
      borderColor: '#10B981',
    },
    permanentBadgeText: {
      fontSize: 10,
      fontWeight: '700',
      color: '#059669',
      fontFamily: 'Manrope_700Bold',
    },
    permanentGrantNotice: {
      ...appTypography.caption,
      color: colors.muted,
      fontSize: 12,
      lineHeight: 16,
      marginVertical: appSpacing.xs,
    },
    premiumActiveTitle: {
      ...appTypography.heading,
      fontSize: 16,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      color: colors.text,
    },
    premiumActiveSubtitle: {
      ...appTypography.caption,
      color: colors.muted,
      fontSize: 12,
      marginTop: 2,
    },

    /* Box dettagli abbonamento Google Play */
    subscriptionDetailsBox: {
      backgroundColor: colors.background,
      borderRadius: appRadius.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: appSpacing.sm,
      marginVertical: appSpacing.xs,
      gap: 6,
    },
    subscriptionDetailRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    subscriptionDetailLabel: {
      ...appTypography.caption,
      color: colors.muted,
      fontSize: 12,
      fontWeight: '600',
    },
    subscriptionDetailValue: {
      ...appTypography.body,
      fontSize: 12.5,
      fontWeight: '700',
      fontFamily: 'Manrope_700Bold',
      color: colors.text,
    },
    statusPill: {
      backgroundColor: 'rgba(16, 185, 129, 0.15)',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: appRadius.full,
    },
    statusPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#059669',
    },
    dateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },

    /* Elenco caratteristiche Premium */
    featureListActive: {
      gap: 6,
      marginTop: appSpacing.xs,
      paddingTop: appSpacing.xs,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    featureItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    featureItemText: {
      ...appTypography.body,
      fontSize: 13,
      color: colors.text,
      fontFamily: 'Manrope_600SemiBold',
    },

    /* Card promozionale compatta per utenti Free */
    compactPromoCard: {
      backgroundColor: colors.card,
      borderRadius: appRadius.lg,
      borderWidth: 1.5,
      borderColor: 'rgba(245, 158, 11, 0.45)',
      padding: appSpacing.md,
      ...appShadows.subtle,
    },
    compactPromoHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: appSpacing.sm,
      marginBottom: appSpacing.sm,
    },
    compactPromoTitleWrap: {
      flex: 1,
    },
    compactPromoEyebrow: {
      ...appTypography.eyebrow,
      color: '#D97706',
      fontSize: 10,
      letterSpacing: 1.1,
    },
    compactPromoTitle: {
      ...appTypography.title,
      fontSize: 17,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      color: colors.text,
      marginTop: 1,
    },
    compactPromoSubtitle: {
      ...appTypography.caption,
      fontSize: 12.5,
      color: colors.muted,
      marginTop: 2,
    },
    compactPlanActions: {
      marginTop: appSpacing.xs,
      gap: appSpacing.xs,
    },
    planCardActions: {
      marginTop: appSpacing.sm,
      paddingTop: appSpacing.xs,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      gap: appSpacing.xs,
    },
  });
