import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  CalendarRange,
  ChevronRight,
  CircleDollarSign,
  FileDown,
  Gauge,
  History,
  Info,
  PencilLine,
  Plus,
  Star,
  Trash2,
  Wrench,
} from 'lucide-react-native';
import { ActionButton } from '../../components/common/ActionButton';
import { AppDialog, AppDialogOptions } from '../../components/common/AppDialog';
import { PrimarySelectionBanner } from '../../components/common/PrimarySelectionBanner';
import { ScreenShell } from '../../components/common/ScreenShell';
import { ScreenContextHeader } from '../../components/common/ScreenContextHeader';
import { MaintenanceItem } from '../../components/maintenance/MaintenanceItem';
import { VehicleIconView } from '../../components/vehicle/VehicleIconView';
import { useApp } from '../../store/AppContext';
import { AppColors, appRadius, appShadows, appSpacing, appTypography } from '../../theme/theme';
import { useAppColors } from '../../theme/ThemeContext';
import {
  formatCurrency,
  formatDate,
  formatMileage,
  getVehicleRecords,
  getVehicleTotalCost,
} from '../../utils/maintenance';
import {
  exportVehicleMaintenanceHistoryPdf,
  savePdfToDeviceAsync,
  sharePdfAsync,
  GeneratePdfResult,
} from '../../services/pdf/pdfExportService';
import { navigateToPremium } from '../../utils/navigationUtils';
import { useTranslation } from 'react-i18next';
import { getTranslatedErrorMessage, translateMaintenanceType } from '../../i18n';

type Props = NativeStackScreenProps<any>;

export const VehicleDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { vehicleId } = route.params ?? {};
  const {
    vehicles,
    maintenanceRecords,
    deleteVehicle,
    setPrimaryVehicle,
    isSettingPrimary,
    requiresPrimarySelection,
    canWriteVehicle,
    canDeleteVehicle,
    canChangePrimaryVehicle,
    canExportPdf,
    refreshPlan,
    openPremiumModal,
  } = useApp();
  const colors = useAppColors();
  const styles = createStyles(colors);
  const [dialog, setDialog] = useState<AppDialogOptions | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [isSettingPrimaryLocal, setIsSettingPrimaryLocal] = useState(false);
  const vehicle = vehicles.find((item) => item.id === vehicleId);

  const isWritable = vehicle ? canWriteVehicle(vehicle.id) : false;

  const handleSetPrimary = async () => {
    if (!vehicle || vehicle.isPrimary || isSettingPrimary || isSettingPrimaryLocal) return;

    if (!canChangePrimaryVehicle) {
      openPremiumModal();
      return;
    }

    setIsSettingPrimaryLocal(true);
    try {
      await setPrimaryVehicle(vehicle.id);
    } catch (err: any) {
      void refreshPlan();
      const code = err?.response?.data?.code || err?.code;
      if (code === 'PRIMARY_VEHICLE_SELECTION_REQUIRED') {
        navigation.navigate('PrimaryVehicleSelection');
        return;
      }
      setDialog({
        tone: 'danger',
        title: t('vehicleDetail.primaryErrorTitle'),
        message: getTranslatedErrorMessage(err, 'vehicleDetail.primaryErrorFallback'),
      });
    } finally {
      setIsSettingPrimaryLocal(false);
    }
  };

  if (!vehicle) {
    return (
      <ScreenShell>
        <Text style={styles.title}>{t('vehicleDetail.notFound')}</Text>
      </ScreenShell>
    );
  }

  const records = getVehicleRecords(vehicle.id, maintenanceRecords);
  const totalCost = getVehicleTotalCost(vehicle.id, maintenanceRecords);

  const showPdfReadyDialog = (result: GeneratePdfResult) => {
    const failuresNote =
      result.attachmentFailures.length > 0
        ? t('vehicleDetail.export.failuresNoteHeader') +
          result.attachmentFailures
            .map((f) => `• ${translateMaintenanceType(f.type)} (${formatDate(f.date)}): ${f.reason}`)
            .join('\n')
        : '';

    setDialog({
      tone: 'success',
      title: t('vehicleDetail.export.pdfReadyTitle'),
      message: t('vehicleDetail.export.pdfReadyMessage', {
        fileName: result.fileName,
        count: records.length,
        failuresNote,
      }),
      confirmLabel: t('vehicleDetail.export.saveToDevice'),
      secondaryLabel: t('vehicleDetail.export.share'),
      cancelLabel: undefined,
      onConfirm: () => {
        void handleSaveToDevice(result);
      },
      onSecondary: () => {
        void handleShareFile(result);
      },
    });
  };

  const handleSaveToDevice = async (pdfResult: GeneratePdfResult) => {
    try {
      const saveRes = await savePdfToDeviceAsync(pdfResult.base64, pdfResult.fileName);
      if (saveRes.status === 'saved') {
        setDialog({
          tone: 'success',
          title: t('vehicleDetail.export.savedTitle'),
          message: t('vehicleDetail.export.savedMessage', { fileName: saveRes.fileName }),
          confirmLabel: t('vehicleDetail.export.shareNow'),
          secondaryLabel: t('vehicleDetail.export.done'),
          onConfirm: () => {
            void handleShareFile(pdfResult);
          },
          onSecondary: () => {
            setDialog(null);
          },
        });
      } else if (saveRes.status === 'cancelled') {
        showPdfReadyDialog(pdfResult);
      } else if (saveRes.status === 'error') {
        setDialog({
          tone: 'danger',
          title: t('vehicleDetail.export.saveErrorTitle'),
          message: saveRes.message,
          confirmLabel: t('vehicleDetail.export.retry'),
          secondaryLabel: t('vehicleDetail.export.shareInstead'),
          onConfirm: () => {
            void handleSaveToDevice(pdfResult);
          },
          onSecondary: () => {
            void handleShareFile(pdfResult);
          },
        });
      }
    } catch (err) {
      setDialog({
        tone: 'danger',
        title: t('vehicleDetail.export.saveErrorTitle'),
        message: getTranslatedErrorMessage(err, 'vehicleDetail.export.saveErrorFallback'),
        confirmLabel: t('vehicleDetail.export.close'),
      });
    }
  };

  const handleShareFile = async (pdfResult: GeneratePdfResult) => {
    try {
      const success = await sharePdfAsync(
        pdfResult.filePath,
        t('vehicleDetail.export.shareSubject', {
          brand: vehicle.brand,
          model: vehicle.model,
          plate: vehicle.plate || '',
        })
      );
      if (!success) {
        setDialog({
          tone: 'info',
          title: t('vehicleDetail.export.shareUnavailableTitle'),
          message: t('vehicleDetail.export.shareUnavailableMessage'),
          confirmLabel: t('vehicleDetail.export.close'),
        });
      } else {
        setDialog({
          tone: 'success',
          title: t('vehicleDetail.export.shareSuccessTitle'),
          message: t('vehicleDetail.export.shareSuccessMessage', { fileName: pdfResult.fileName }),
          confirmLabel: t('vehicleDetail.export.saveToDevice'),
          secondaryLabel: t('vehicleDetail.export.done'),
          onConfirm: () => {
            void handleSaveToDevice(pdfResult);
          },
          onSecondary: () => {
            setDialog(null);
          },
        });
      }
    } catch (err) {
      setDialog({
        tone: 'danger',
        title: t('vehicleDetail.export.shareErrorTitle'),
        message: getTranslatedErrorMessage(err, 'vehicleDetail.export.shareErrorFallback'),
        confirmLabel: t('vehicleDetail.export.close'),
      });
    }
  };

  const handleExportPdf = async () => {
    if (isExporting || !vehicle) return;

    if (!canExportPdf) {
      openPremiumModal();
      return;
    }

    if (records.length === 0) {
      setDialog({
        tone: 'info',
        title: t('vehicleDetail.export.noRecordsTitle'),
        message: t('vehicleDetail.export.noRecordsMessage'),
        confirmLabel: isWritable ? t('vehicleDetail.export.addMaintenance') : undefined,
        cancelLabel: t('vehicleDetail.export.close'),
        onConfirm: isWritable
          ? () => {
              navigation.navigate('MaintenanceForm', { vehicleId: vehicle.id, mode: 'create' });
            }
          : undefined,
      });
      return;
    }
    setIsExporting(true);
    setExportProgress(t('vehicleDetail.documents.startingExport'));

    try {
      const result = await exportVehicleMaintenanceHistoryPdf(
        vehicle,
        records,
        (step) => setExportProgress(step)
      );

      showPdfReadyDialog(result);
    } catch (error) {
      setDialog({
        tone: 'danger',
        title: t('vehicleDetail.export.exportFailedTitle'),
        message: getTranslatedErrorMessage(error, 'vehicleDetail.export.exportFailedFallback'),
        confirmLabel: t('vehicleDetail.export.close'),
      });
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const removeVehicle = async () => {
    try {
      await deleteVehicle(vehicle.id);
      navigation.goBack();
    } catch (error) {
      setDialog({
        title: t('vehicleDetail.dangerZone.deleteErrorTitle'),
        message: getTranslatedErrorMessage(error, 'vehicleDetail.dangerZone.deleteErrorFallback'),
      });
    }
  };

  const handleDeleteVehicle = () => {
    if (!canDeleteVehicle) {
      openPremiumModal();
      return;
    }
    setDialog({
      tone: 'danger',
      title: t('vehicleDetail.dangerZone.deleteTitle'),
      message: t('vehicleDetail.dangerZone.deleteMessage'),
      confirmLabel: t('vehicleDetail.dangerZone.deleteConfirm'),
      onConfirm: () => { void removeVehicle(); },
    });
  };

  return (
    <ScreenShell>
      {/* Banner Scelta Veicolo Obbligatoria per Free */}
      {requiresPrimarySelection ? (
        <PrimarySelectionBanner onSelectPress={() => navigation.navigate('PrimaryVehicleSelection')} />
      ) : null}

      {/* Intestazione di navigazione */}
      <ScreenContextHeader label={t('vehicleDetail.headerLabel')} onBack={() => navigation.goBack()} />

      {/* Avviso Veicolo Secondario in sola consultazione */}
      {!isWritable && !requiresPrimarySelection ? (
        <View style={styles.secondaryNoticeCard}>
          <View style={styles.secondaryNoticeIconWrap}>
            <Info size={16} color={colors.primary} />
          </View>
          <Text style={styles.secondaryNoticeText}>{t('vehicleDetail.readOnlyNotice')}</Text>
        </View>
      ) : null}

      {/* 1. Hero Card: Identità del Veicolo */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              vehicle.isPrimary
                ? t('vehicleDetail.primaryAccessibility', {
                    brand: vehicle.brand,
                    model: vehicle.model,
                  })
                : t('vehicleDetail.setPrimaryAccessibility', {
                    brand: vehicle.brand,
                    model: vehicle.model,
                  })
            }
            onPress={handleSetPrimary}
            hitSlop={6}
            style={styles.heroIconContainer}
          >
            <View style={styles.heroIconWrap}>
              <VehicleIconView icon={vehicle.icon} size={28} color={colors.primary} strokeWidth={2} />
            </View>
            {vehicle.isPrimary ? (
              <View style={styles.heroPrimaryBadgeCorner}>
                {isSettingPrimaryLocal ? (
                  <ActivityIndicator size={11} color="#F59E0B" />
                ) : (
                  <Star size={11} color="#F59E0B" fill="#F59E0B" strokeWidth={2} />
                )}
              </View>
            ) : isSettingPrimaryLocal ? (
              <View style={styles.heroPrimaryBadgeCorner}>
                <ActivityIndicator size={11} color="#F59E0B" />
              </View>
            ) : null}
          </Pressable>

          <View style={styles.heroCopy}>
            <Text style={styles.heroTitle} numberOfLines={2}>
              {vehicle.brand} {vehicle.model}
            </Text>
            <Text style={styles.heroSubtitle}>
              {vehicle.year
                ? t('vehicleDetail.yearPrefix', { year: vehicle.year })
                : t('vehicleDetail.registeredFallback')}
            </Text>
          </View>
        </View>

        <View style={styles.heroDivider} />

        <View style={styles.heroBottomRow}>
          <View style={styles.heroBottomLeft}>
            <View style={styles.plateBadge}>
              <Text style={styles.plateText}>{vehicle.plate || t('vehicleDetail.noPlate')}</Text>
            </View>
          </View>
          <View style={styles.heroMileageSnippet}>
            <Gauge size={15} color={colors.primary} strokeWidth={2.2} />
            <Text style={styles.heroMileageText} numberOfLines={1}>
              {formatMileage(vehicle.mileage)}
            </Text>
          </View>
        </View>
      </View>

      {/* 2. Metriche del Veicolo (2 card bilanciate ed equilibrate) */}
      <View style={styles.metricsRow}>
        {/* Ultimo Intervento */}
        <View style={styles.metricCard}>
          <View style={styles.metricIconWrap}>
            <CalendarRange size={18} color={colors.primary} strokeWidth={2.2} />
          </View>
          <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>
            {records[0] ? formatDate(records[0].date) : t('vehicleDetail.metrics.noService')}
          </Text>
          <Text style={styles.metricLabel} numberOfLines={1}>
            {t('vehicleDetail.metrics.lastService')}
          </Text>
        </View>

        {/* Costi Totali */}
        <View style={styles.metricCard}>
          <View style={styles.metricIconWrap}>
            <CircleDollarSign size={18} color={colors.primary} strokeWidth={2.2} />
          </View>
          <Text style={[styles.metricValue, styles.metricHighlight]} numberOfLines={1} adjustsFontSizeToFit>
            {formatCurrency(totalCost)}
          </Text>
          <Text style={styles.metricLabel} numberOfLines={1}>
            {t('vehicleDetail.metrics.totalSpent')}
          </Text>
        </View>
      </View>

      {/* 3. Gerarchia delle Azioni: Primaria + Azioni Secondarie Affiancate (solo se veicolo scrivibile) */}
      {isWritable ? (
        <View style={styles.actionsBlock}>
          <ActionButton
            title={t('vehicleDetail.actions.addMaintenance')}
            icon={<Plus size={18} color={colors.white} strokeWidth={2.4} />}
            onPress={() => navigation.navigate('MaintenanceForm', { vehicleId: vehicle.id, mode: 'create' })}
            style={styles.primaryActionButton}
          />

          <View style={styles.secondaryActionsRow}>
            <View style={styles.secondaryActionCol}>
              <ActionButton
                title={t('vehicleDetail.actions.updateMileage')}
                variant="secondary"
                icon={<Gauge size={15} color={colors.primary} strokeWidth={2} />}
                onPress={() => navigation.navigate('VehicleForm', { mode: 'mileage', vehicleId: vehicle.id })}
              />
            </View>
            <View style={styles.secondaryActionCol}>
              <ActionButton
                title={t('vehicleDetail.actions.editVehicle')}
                variant="secondary"
                icon={<PencilLine size={15} color={colors.primary} strokeWidth={2} />}
                onPress={() => navigation.navigate('VehicleForm', { mode: 'edit', vehicleId: vehicle.id })}
              />
            </View>
          </View>
        </View>
      ) : null}

      {/* 4. Attività Recenti */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <Text style={styles.sectionTitle}>{t('vehicleDetail.recentServices.title')}</Text>
          {records.length > 0 ? (
            <View style={styles.counterBadge}>
              <Text style={styles.counterBadgeText}>{records.length}</Text>
            </View>
          ) : null}
        </View>
        {records.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('vehicleDetail.recentServices.seeAllAccessibility', { count: records.length })}
            onPress={() => navigation.navigate('MaintenanceHistory', { vehicleId: vehicle.id })}
            style={({ pressed }) => [styles.seeAllButton, pressed && styles.seeAllButtonPressed]}
            hitSlop={8}
          >
            <Text style={styles.seeAllText}>{t('vehicleDetail.recentServices.seeAll')}</Text>
            <ChevronRight size={14} color={colors.primary} strokeWidth={2.4} />
          </Pressable>
        ) : null}
      </View>

      {records.length > 0 ? (
        <View style={styles.activitiesList}>
          {records.slice(0, 2).map((record) => (
            <MaintenanceItem
              key={record.id}
              record={record}
              onPress={() => navigation.navigate('MaintenanceDetail', { maintenanceId: record.id })}
            />
          ))}
        </View>
      ) : (
        /* Stato vuoto curato ed elegante */
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconWrap}>
            <Wrench size={26} color={colors.primary} strokeWidth={1.8} />
          </View>
          <Text style={styles.emptyTitle}>{t('vehicleDetail.recentServices.emptyTitle')}</Text>
          <Text style={styles.emptySubtitle}>
            {isWritable
              ? t('vehicleDetail.recentServices.emptySubtitleWritable')
              : t('vehicleDetail.recentServices.emptySubtitleReadOnly')}
          </Text>
          {isWritable ? (
            <ActionButton
              title={t('vehicleDetail.recentServices.emptyCta')}
              size="compact"
              icon={<Plus size={15} color={colors.white} strokeWidth={2.4} />}
              onPress={() => navigation.navigate('MaintenanceForm', { vehicleId: vehicle.id, mode: 'create' })}
              style={styles.emptyButton}
            />
          ) : null}
        </View>
      )}

      {/* 5. Sezione Storico e Documenti */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t('vehicleDetail.documents.sectionTitle')}</Text>
      </View>

      <View style={styles.documentsCard}>
        <View style={styles.documentHeaderRow}>
          <View style={styles.documentIconWrap}>
            <FileDown size={20} color={colors.primary} strokeWidth={2} />
          </View>
          <View style={styles.documentCopy}>
            <Text style={styles.documentTitle}>{t('vehicleDetail.documents.cardTitle')}</Text>
            <Text style={styles.documentSubtitle}>{t('vehicleDetail.documents.cardSubtitle')}</Text>
          </View>
        </View>

        <View style={styles.documentButtons}>
          <ActionButton
            title={
              isExporting
                ? exportProgress || t('vehicleDetail.documents.exportingPdf')
                : t('vehicleDetail.documents.exportPdf')
            }
            variant="secondary"
            icon={<FileDown size={16} color={colors.primary} strokeWidth={2} />}
            loading={isExporting}
            loadingTitle={exportProgress || t('vehicleDetail.documents.exportingPdf')}
            disabled={isExporting}
            onPress={handleExportPdf}
            style={styles.documentActionButton}
          />

          <ActionButton
            title={t('vehicleDetail.documents.openHistory')}
            variant="secondary"
            icon={<History size={16} color={colors.primary} strokeWidth={2} />}
            onPress={() => navigation.navigate('MaintenanceHistory', { vehicleId: vehicle.id })}
            style={styles.documentActionButton}
          />
        </View>
      </View>

      {/* 6. Gestione ed Eliminazione Veicolo (Zona Cautela separata) */}
      <View style={styles.dangerZone}>
        <Text style={styles.dangerEyebrow}>{t('vehicleDetail.dangerZone.eyebrow')}</Text>
        <ActionButton
          title={t('vehicleDetail.dangerZone.deleteCta')}
          variant="danger"
          icon={<Trash2 size={16} color={colors.danger} strokeWidth={2} />}
          onPress={handleDeleteVehicle}
        />
      </View>

      {/* Dialog Modale per Conferme, Informazioni ed Errori */}
      <AppDialog
        visible={dialog !== null}
        title={dialog?.title ?? ''}
        message={dialog?.message ?? ''}
        tone={dialog?.tone}
        confirmLabel={dialog?.confirmLabel}
        cancelLabel={dialog?.cancelLabel}
        secondaryLabel={dialog?.secondaryLabel}
        onSecondary={dialog?.onSecondary}
        showCloseButton={dialog?.showCloseButton}
        onConfirm={dialog?.onConfirm}
        onDismiss={() => setDialog(null)}
      />
    </ScreenShell>
  );
};

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    secondaryNoticeCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: appSpacing.sm,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: appRadius.md,
      padding: appSpacing.md,
      marginBottom: appSpacing.md,
    },
    secondaryNoticeIconWrap: {
      width: 28,
      height: 28,
      borderRadius: appRadius.sm,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryNoticeText: {
      flex: 1,
      ...appTypography.caption,
      color: colors.text,
      fontSize: 12.5,
      lineHeight: 17,
    },
    title: {
      ...appTypography.title,
      color: colors.text,
      marginVertical: appSpacing.md,
    },
    /* 1. Hero Card Veicolo */
    heroCard: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      padding: appSpacing.md,
      marginBottom: appSpacing.md,
      marginTop: appSpacing.xs,
      ...appShadows.subtle,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    heroIconContainer: {
      position: 'relative',
      marginRight: appSpacing.md,
    },
    heroIconWrap: {
      width: 56,
      height: 56,
      borderRadius: appRadius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroPrimaryBadgeCorner: {
      position: 'absolute',
      top: -3,
      left: -3,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.card,
      borderWidth: 1.5,
      borderColor: '#F59E0B',
      alignItems: 'center',
      justifyContent: 'center',
      ...appShadows.subtle,
    },
    heroCopy: {
      flex: 1,
      justifyContent: 'center',
    },
    heroTitle: {
      ...appTypography.heading,
      fontSize: 22,
      lineHeight: 28,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      color: colors.text,
    },
    heroSubtitle: {
      ...appTypography.caption,
      color: colors.muted,
      marginTop: 2,
    },
    heroDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: appSpacing.sm + 2,
    },
    heroBottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: appSpacing.xs,
    },
    heroBottomLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    plateBadge: {
      backgroundColor: colors.background,
      borderColor: colors.border,
      borderRadius: appRadius.sm,
      borderWidth: 1.5,
      paddingHorizontal: appSpacing.sm,
      paddingVertical: 3,
    },
    plateText: {
      color: colors.text,
      fontSize: 13,
      fontFamily: 'Manrope_800ExtraBold',
      letterSpacing: 1.2,
      textTransform: 'uppercase',
    },
    heroMileageSnippet: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.background,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: appRadius.sm,
      paddingHorizontal: appSpacing.sm,
      paddingVertical: 4,
    },
    heroMileageText: {
      ...appTypography.caption,
      color: colors.text,
      fontFamily: 'Manrope_700Bold',
      fontSize: 13,
    },

    /* 2. Metriche del Veicolo */
    metricsRow: {
      flexDirection: 'row',
      gap: appSpacing.sm,
      marginBottom: appSpacing.md,
    },
    metricCard: {
      flex: 1,
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.md,
      borderWidth: 1,
      paddingVertical: appSpacing.md,
      paddingHorizontal: appSpacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
      ...appShadows.subtle,
      minHeight: 96,
    },
    metricIconWrap: {
      width: 34,
      height: 34,
      borderRadius: appRadius.full,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    metricValue: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      color: colors.text,
      textAlign: 'center',
      width: '100%',
    },
    metricHighlight: {
      color: colors.primary,
    },
    metricLabel: {
      fontSize: 11,
      color: colors.muted,
      fontFamily: 'Manrope_600SemiBold',
      textAlign: 'center',
      marginTop: 2,
    },

    /* 3. Azioni */
    actionsBlock: {
      marginBottom: appSpacing.lg,
      gap: appSpacing.xs,
    },
    primaryActionButton: {
      marginBottom: 2,
    },
    secondaryActionsRow: {
      flexDirection: 'row',
      gap: appSpacing.xs,
    },
    secondaryActionCol: {
      flex: 1,
    },

    /* 4. Attività Recenti */
    sectionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: appSpacing.sm,
      marginTop: appSpacing.xs,
    },
    sectionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: appSpacing.xs,
    },
    sectionTitle: {
      ...appTypography.sectionTitle,
      color: colors.text,
      fontSize: 17,
      fontFamily: 'Manrope_700Bold',
    },
    counterBadge: {
      backgroundColor: colors.primarySoft,
      borderRadius: appRadius.full,
      paddingHorizontal: 7,
      paddingVertical: 1,
    },
    counterBadgeText: {
      color: colors.primary,
      fontSize: 11,
      fontFamily: 'Manrope_700Bold',
    },
    seeAllButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingVertical: 4,
      paddingHorizontal: 2,
    },
    seeAllButtonPressed: {
      opacity: 0.6,
    },
    seeAllText: {
      color: colors.primary,
      fontSize: 12,
      fontFamily: 'Manrope_700Bold',
    },
    activitiesList: {
      marginBottom: appSpacing.md,
    },
    emptyCard: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      padding: appSpacing.lg,
      alignItems: 'center',
      marginBottom: appSpacing.lg,
      ...appShadows.subtle,
    },
    emptyIconWrap: {
      width: 48,
      height: 48,
      borderRadius: appRadius.full,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: appSpacing.sm,
    },
    emptyTitle: {
      ...appTypography.cardTitle,
      color: colors.text,
      fontSize: 15,
      textAlign: 'center',
      marginBottom: 4,
    },
    emptySubtitle: {
      ...appTypography.caption,
      color: colors.muted,
      textAlign: 'center',
      lineHeight: 18,
      marginBottom: appSpacing.md,
      maxWidth: 280,
    },
    emptyButton: {
      minWidth: 180,
    },

    /* 5. Storico e Documenti */
    documentsCard: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      padding: appSpacing.md,
      marginBottom: appSpacing.xl,
      ...appShadows.subtle,
    },
    documentHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: appSpacing.sm,
      marginBottom: appSpacing.md,
    },
    documentIconWrap: {
      width: 42,
      height: 42,
      borderRadius: appRadius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    documentCopy: {
      flex: 1,
    },
    documentTitle: {
      ...appTypography.cardTitle,
      color: colors.text,
      fontSize: 14,
      fontFamily: 'Manrope_700Bold',
    },
    documentSubtitle: {
      ...appTypography.caption,
      color: colors.muted,
      fontSize: 11,
      lineHeight: 16,
      marginTop: 1,
    },
    documentButtons: {
      gap: appSpacing.xs,
    },
    documentActionButton: {
      marginTop: 0,
    },

    /* 6. Gestione Veicolo / Pericolo */
    dangerZone: {
      borderTopColor: colors.border,
      borderTopWidth: 1,
      paddingTop: appSpacing.lg,
      marginBottom: appSpacing.xxl,
    },
    dangerEyebrow: {
      ...appTypography.eyebrow,
      color: colors.muted,
      fontSize: 10,
      letterSpacing: 1,
      marginBottom: appSpacing.sm,
      marginLeft: 2,
    },
  });
