import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ArrowRight, CarFront, Plus, ReceiptText, Wrench } from 'lucide-react-native';
import { ScreenShell } from '../../components/common/ScreenShell';
import { ActionButton } from '../../components/common/ActionButton';
import { AppDialog } from '../../components/common/AppDialog';
import { PrimarySelectionBanner } from '../../components/common/PrimarySelectionBanner';
import { MaintenanceItem } from '../../components/maintenance/MaintenanceItem';
import { VehicleCard } from '../../components/vehicle/VehicleCard';
import { useApp } from '../../store/AppContext';
import { AppColors, appRadius, appShadows, appSpacing, appTypography } from '../../theme/theme';
import { useAppColors } from '../../theme/ThemeContext';
import { formatCurrency, getRecentMaintenanceRecords } from '../../utils/maintenance';
import { navigateToPremium } from '../../utils/navigationUtils';
import { Vehicle } from '../../types';
import { useTranslation } from 'react-i18next';
import { getTranslatedErrorMessage } from '../../i18n';

type Props = NativeStackScreenProps<any>;

export const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const {
    user,
    vehicles,
    maintenanceRecords,
    costSummary,
    welcomePending,
    dismissWelcome,
    setPrimaryVehicle,
    requiresPrimarySelection,
    canAddVehicle,
    canChangePrimaryVehicle,
    isPremium,
    refreshPlan,
    openPremiumModal,
  } = useApp();
  const colors = useAppColors();
  const styles = createStyles(colors);
  const [primaryErrorDialog, setPrimaryErrorDialog] = useState<string | null>(null);

  // La Home mostra sempre ed esclusivamente il singolo veicolo principale
  const primaryVehicle = useMemo(() => {
    if (vehicles.length === 0) return null;
    return vehicles.find((v) => v.isPrimary) || vehicles[0];
  }, [vehicles]);

  // Manutenzioni e spese associate esclusivamente all'unico veicolo principale visibile in Home
  const primaryVehicleRecords = useMemo(() => {
    if (!primaryVehicle) return [];
    return maintenanceRecords.filter((record) => record.vehicleId === primaryVehicle.id);
  }, [maintenanceRecords, primaryVehicle]);

  const totalSpent = useMemo(() => {
    return primaryVehicleRecords.reduce((sum, record) => sum + record.cost, 0);
  }, [primaryVehicleRecords]);

  const recentRecords = useMemo(() => {
    return getRecentMaintenanceRecords(primaryVehicleRecords).slice(0, 3);
  }, [primaryVehicleRecords]);

  const handleAddVehiclePress = () => {
    if (requiresPrimarySelection) {
      navigation.navigate('PrimaryVehicleSelection');
      return;
    }
    if (!canAddVehicle) {
      openPremiumModal();
      return;
    }
    navigation.navigate('VehicleForm', { mode: 'create' });
  };

  const handleSetPrimary = async (vehicle: Vehicle) => {
    if (vehicle.isPrimary) return;

    if (!canChangePrimaryVehicle) {
      openPremiumModal();
      return;
    }

    try {
      await setPrimaryVehicle(vehicle.id);
    } catch (err: any) {
      const code = err?.response?.data?.code || err?.code;
      if (code === 'PRIMARY_VEHICLE_SELECTION_REQUIRED') {
        void refreshPlan();
        navigation.navigate('PrimaryVehicleSelection');
        return;
      }
      if (code === 'UPGRADE_REQUIRED') {
        void refreshPlan();
      }
      setPrimaryErrorDialog(getTranslatedErrorMessage(err, 'home.primaryErrorFallback'));
    }
  };

  return (
    <ScreenShell>
      {/* Banner Scelta Veicolo Obbligatoria per Free */}
      {requiresPrimarySelection ? (
        <PrimarySelectionBanner onSelectPress={() => navigation.navigate('PrimaryVehicleSelection')} />
      ) : null}

      {/* Intestazione */}
      <View style={styles.headerBlock}>
        <Text style={styles.eyebrow}>{t('home.eyebrow')}</Text>
        <Text style={styles.greeting} numberOfLines={1}>
          {t('home.greeting', { name: user?.name ?? t('home.defaultName') })}
        </Text>
        <Text style={styles.subtitle}>{t('home.subtitle')}</Text>
      </View>

      {/* Card della spesa registrata */}
      <View style={styles.costCard}>
        <View style={styles.costIcon}>
          <ReceiptText size={20} color={colors.accent} strokeWidth={2} />
        </View>
        <View style={styles.costInfo}>
          <Text style={styles.costLabel}>{t('home.recordedExpenseLabel')}</Text>
          <Text style={styles.costValue}>{formatCurrency(totalSpent)}</Text>
        </View>
      </View>

      {/* Sezione veicolo principale */}
      <View style={styles.sectionHeaderRow}>
        <View style={styles.sectionTitleBlock}>
          <Text style={styles.sectionTitle}>{t('home.primarySectionTitle')}</Text>
        </View>
        <ActionButton
          title={t('home.addCta')}
          variant="secondary"
          size="compact"
          icon={<Plus size={14} color={colors.primary} strokeWidth={2.4} />}
          onPress={handleAddVehiclePress}
        />
      </View>

      {!primaryVehicle ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIconWrap}>
            <CarFront size={30} color={colors.primary} strokeWidth={1.8} />
          </View>
          <Text style={styles.emptyTitle}>{t('home.emptyGarage.title')}</Text>
          <Text style={styles.emptySubtitle}>{t('home.emptyGarage.message')}</Text>
          <ActionButton
            title={t('home.emptyGarage.cta')}
            icon={<Plus size={16} color={colors.white} strokeWidth={2.4} />}
            onPress={handleAddVehiclePress}
          />
        </View>
      ) : (
        <View style={styles.vehiclesList}>
          <VehicleCard
            vehicle={primaryVehicle}
            records={primaryVehicleRecords}
            onPress={() => navigation.navigate('VehicleDetail', { vehicleId: primaryVehicle.id })}
            onSetPrimary={handleSetPrimary}
          />
        </View>
      )}

      {/* Sezione attività recenti */}
      <View style={[styles.sectionHeaderRow, styles.activitiesHeader]}>
        <View style={styles.sectionTitleBlock}>
          <Text style={styles.sectionTitle}>{t('home.recentActivity.sectionTitle')}</Text>
          {recentRecords.length > 0 ? (
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{recentRecords.length}</Text>
            </View>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('home.recentActivity.seeAllAccessibility')}
          style={({ pressed }) => [styles.link, pressed && styles.linkPressed]}
          onPress={() => navigation.navigate('ActivitiesTab')}
        >
          <Text style={styles.linkText}>{t('home.recentActivity.seeAll')}</Text>
          <ArrowRight size={14} color={colors.primary} strokeWidth={2.4} />
        </Pressable>
      </View>

      {recentRecords.length === 0 ? (
        <View style={styles.emptyActivitiesCard}>
          <Wrench size={18} color={colors.muted} strokeWidth={1.8} />
          <Text style={styles.emptyActivitiesText}>{t('home.recentActivity.empty')}</Text>
        </View>
      ) : (
        <View style={styles.activitiesList}>
          {recentRecords.map((record) => {
            const vehicle = vehicles.find((item) => item.id === record.vehicleId);
            return (
              <MaintenanceItem
                key={record.id}
                record={record}
                vehicle={vehicle ? { brand: vehicle.brand, model: vehicle.model, plate: vehicle.plate } : undefined}
                onPress={() => navigation.navigate('MaintenanceDetail', { maintenanceId: record.id })}
              />
            );
          })}
        </View>
      )}

      {/* Welcome Dialog */}
      <AppDialog
        visible={welcomePending}
        title={t('home.welcomeDialog.title')}
        message={t('home.welcomeDialog.message')}
        confirmLabel={t('home.welcomeDialog.confirm')}
        cancelLabel={t('home.welcomeDialog.cancel')}
        tone="info"
        onConfirm={() => {
          dismissWelcome();
          navigation.navigate('VehicleForm', { mode: 'create' });
        }}
        onDismiss={dismissWelcome}
      />

      {/* Primary Vehicle Error Dialog */}
      <AppDialog
        visible={primaryErrorDialog !== null}
        title={t('home.primaryErrorTitle')}
        message={primaryErrorDialog ?? ''}
        tone="danger"
        onDismiss={() => setPrimaryErrorDialog(null)}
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
    greeting: {
      ...appTypography.display,
      fontSize: 28,
      lineHeight: 34,
      color: colors.text,
      letterSpacing: -0.4,
    },
    subtitle: {
      ...appTypography.body,
      fontSize: 14,
      color: colors.muted,
      marginTop: 2,
    },
    costCard: {
      alignItems: 'center',
      backgroundColor: colors.primaryDark,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      borderColor: `${colors.accent}2E`,
      flexDirection: 'row',
      gap: appSpacing.md,
      marginBottom: appSpacing.lg,
      padding: appSpacing.lg,
      ...appShadows.card,
    },
    costIcon: {
      alignItems: 'center',
      backgroundColor: `${colors.accent}26`,
      borderRadius: appRadius.md,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
    costInfo: {
      flex: 1,
    },
    costLabel: {
      ...appTypography.eyebrow,
      color: colors.accent,
      letterSpacing: 0.9,
    },
    costValue: {
      color: colors.white,
      fontSize: 26,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      marginTop: 2,
      letterSpacing: -0.3,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: appSpacing.sm,
    },
    sectionTitleBlock: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: appSpacing.xs,
    },
    sectionTitle: {
      ...appTypography.sectionTitle,
      color: colors.text,
    },
    countBadge: {
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: appRadius.full,
    },
    countBadgeText: {
      ...appTypography.badge,
      color: colors.primary,
      fontSize: 11,
    },
    vehiclesList: {
      marginBottom: 0,
    },
    emptyState: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      paddingVertical: appSpacing.xl,
      paddingHorizontal: appSpacing.lg,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: appSpacing.md,
      ...appShadows.subtle,
    },
    emptyIconWrap: {
      width: 58,
      height: 58,
      borderRadius: appRadius.full,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: appSpacing.sm,
    },
    emptyTitle: {
      ...appTypography.title,
      fontSize: 17,
      color: colors.text,
      marginBottom: 4,
    },
    emptySubtitle: {
      ...appTypography.body,
      fontSize: 13,
      color: colors.muted,
      textAlign: 'center',
      lineHeight: 18,
      marginBottom: appSpacing.md,
      paddingHorizontal: appSpacing.sm,
    },
    activitiesHeader: {
      marginTop: appSpacing.sm,
    },
    link: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 4,
      paddingHorizontal: 8,
      borderRadius: appRadius.full,
    },
    linkPressed: {
      backgroundColor: colors.primarySoft,
    },
    linkText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '700',
      fontFamily: 'Manrope_700Bold',
    },
    emptyActivitiesCard: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: appSpacing.sm,
      padding: appSpacing.md,
      marginBottom: appSpacing.sm,
      ...appShadows.subtle,
    },
    emptyActivitiesText: {
      ...appTypography.body,
      color: colors.muted,
      fontSize: 13,
    },
    activitiesList: {
      gap: 0,
    },
  });
