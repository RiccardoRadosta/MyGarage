import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CalendarDays, Check, Gauge, Search, X } from 'lucide-react-native';
import { TextInput } from 'react-native-paper';
import { ScreenShell } from '../../components/common/ScreenShell';
import { ActionButton } from '../../components/common/ActionButton';
import { AppDialog, AppDialogOptions } from '../../components/common/AppDialog';
import { ScreenContextHeader } from '../../components/common/ScreenContextHeader';
import { VehicleIconView, vehicleIconOptions } from '../../components/vehicle/VehicleIconView';
import { useApp } from '../../store/AppContext';
import { ApiError } from '../../services/api/ApiClient';
import { AppColors, appRadius, appShadows, appSpacing, appTypography } from '../../theme/theme';
import { useAppColors } from '../../theme/ThemeContext';
import { VehicleIconId } from '../../types';
import { formatMileage } from '../../utils/maintenance';
import { navigateToPremium } from '../../utils/navigationUtils';
import { useTranslation } from 'react-i18next';
import { getTranslatedErrorMessage } from '../../i18n';

type Props = NativeStackScreenProps<any>;

const MIN_YEAR = 1900;

export const normalizePlate = (value: string): string => {
  return value.trim().replace(/\s+/g, ' ').toUpperCase();
};

export const getCanonicalPlate = (value: string): string => {
  return value.replace(/[\s-]/g, '').toUpperCase();
};

export const VehicleFormScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t, i18n } = useTranslation();
  const { addVehicle, updateVehicle, vehicles, requiresPrimarySelection, canAddVehicle, canWriteVehicle, refreshPlan, openPremiumModal } = useApp();
  const colors = useAppColors();
  const styles = createStyles(colors);

  const currentYear = new Date().getFullYear();

  const mode = route.params?.mode ?? 'create';
  const vehicleId = route.params?.vehicleId;
  const vehicle = vehicles.find((item) => item.id === vehicleId);

  const [brand, setBrand] = useState(vehicle?.brand ?? '');
  const [model, setModel] = useState(vehicle?.model ?? '');
  const [year, setYear] = useState(vehicle?.year ? String(vehicle.year) : '');
  const [plate, setPlate] = useState(vehicle?.plate ?? '');
  const [mileage, setMileage] = useState(vehicle?.mileage ? String(vehicle.mileage) : '');
  const [vehicleIcon, setVehicleIcon] = useState<VehicleIconId>(vehicle?.icon ?? 'carFront');

  const [yearPickerVisible, setYearPickerVisible] = useState(false);
  const [yearSearch, setYearSearch] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [dialog, setDialog] = useState<AppDialogOptions | null>(null);
  const [errors, setErrors] = useState<{
    brand?: string;
    model?: string;
    year?: string;
    plate?: string;
    mileage?: string;
  }>({});

  const isMileageMode = mode === 'mileage';
  const isDetailsMode = mode === 'edit';

  useEffect(() => {
    if (requiresPrimarySelection) {
      navigation.navigate('PrimaryVehicleSelection');
      return;
    }

    if (mode === 'create' && !canAddVehicle) {
      setDialog({
        tone: 'info',
        title: t('vehicleForm.dialogs.freeLimitTitle'),
        message: t('vehicleForm.dialogs.freeLimitMessage'),
        confirmLabel: t('vehicleForm.dialogs.freeLimitConfirm'),
        cancelLabel: t('vehicleForm.dialogs.freeLimitBack'),
        onConfirm: () => {
          setDialog(null);
          openPremiumModal();
        },
        onCancel: () => {
          setDialog(null);
          navigation.goBack();
        },
        onDismiss: () => {
          setDialog(null);
        },
      });
      return;
    }

    if ((mode === 'edit' || mode === 'mileage') && vehicle && !canWriteVehicle(vehicle.id)) {
      setDialog({
        tone: 'info',
        title: t('vehicleForm.dialogs.readOnlyTitle'),
        message: t('vehicleForm.dialogs.readOnlyMessage'),
        confirmLabel: t('vehicleForm.dialogs.readOnlyBack'),
        onConfirm: () => {
          setDialog(null);
          navigation.goBack();
        },
        onDismiss: () => {
          setDialog(null);
          navigation.goBack();
        },
      });
    }
  }, [requiresPrimarySelection, mode, canAddVehicle, vehicle, canWriteVehicle, t]);

  const screenTitle = isMileageMode
    ? t('vehicleForm.titleMileage')
    : isDetailsMode
      ? t('vehicleForm.titleEdit', {
          target: vehicle ? `${vehicle.brand} ${vehicle.model}` : t('vehicleForm.titleEditFallback'),
        })
      : t('vehicleForm.titleAdd');

  const screenSubtitle = isMileageMode
    ? t('vehicleForm.subtitleMileage')
    : isDetailsMode
      ? t('vehicleForm.subtitleEdit')
      : t('vehicleForm.subtitleAdd');

  const screenContextLabel = isMileageMode
    ? t('vehicleForm.headerMileage')
    : isDetailsMode
      ? t('vehicleForm.headerEdit')
      : t('vehicleForm.headerAdd');

  useEffect(() => {
    if (vehicle) {
      setBrand(vehicle.brand);
      setModel(vehicle.model);
      setYear(String(vehicle.year));
      setPlate(vehicle.plate);
      setMileage(String(vehicle.mileage));
      setVehicleIcon(vehicle.icon);
    }
  }, [vehicle]);

  const allYears = useMemo(() => {
    return Array.from({ length: currentYear - MIN_YEAR + 1 }, (_, i) => currentYear - i);
  }, [currentYear]);

  const visibleYears = useMemo(() => {
    const trimmed = yearSearch.trim();
    if (!trimmed) return allYears;
    return allYears.filter((item) => String(item).includes(trimmed));
  }, [allYears, yearSearch]);

  const handleSelectYear = (selected: number) => {
    setYear(String(selected));
    setYearPickerVisible(false);
    setYearSearch('');
    if (errors.year) {
      setErrors((prev) => ({ ...prev, year: undefined }));
    }
  };

  const handleSave = async () => {
    if (requiresPrimarySelection) {
      navigation.navigate('PrimaryVehicleSelection');
      return;
    }

    if (mode === 'create' && !canAddVehicle) {
      setDialog({
        tone: 'info',
        title: t('vehicleForm.dialogs.freeLimitTitle'),
        message: t('vehicleForm.dialogs.freeLimitMessage'),
        confirmLabel: t('vehicleForm.dialogs.freeLimitConfirm'),
        cancelLabel: t('vehicleForm.dialogs.freeLimitClose'),
        onConfirm: () => {
          setDialog(null);
          openPremiumModal();
        },
      });
      return;
    }

    if ((mode === 'edit' || mode === 'mileage') && vehicle && !canWriteVehicle(vehicle.id)) {
      setDialog({
        tone: 'info',
        title: t('vehicleForm.dialogs.readOnlyTitle'),
        message: t('vehicleForm.dialogs.readOnlyMessage'),
        confirmLabel: t('vehicleForm.dialogs.readOnlyBack'),
        onConfirm: () => {
          setDialog(null);
          navigation.goBack();
        },
      });
      return;
    }

    if (mode !== 'create' && !vehicle) {
      setDialog({
        title: t('vehicleForm.dialogs.notFoundTitle'),
        message: t('vehicleForm.dialogs.notFoundMessage'),
        tone: 'danger',
      });
      return;
    }

    const nextErrors: typeof errors = {};

    const trimmedBrand = brand.trim().replace(/\s+/g, ' ');
    const trimmedModel = model.trim().replace(/\s+/g, ' ');
    const cleanedPlate = normalizePlate(plate);
    const cleanedMileage = mileage.trim();
    const numericMileage = Number(cleanedMileage);

    if (!isMileageMode) {
      // 1. Validazione Marca
      if (!trimmedBrand) {
        nextErrors.brand = t('vehicleForm.validation.brandRequired');
      } else if (trimmedBrand.length > 80) {
        nextErrors.brand = t('vehicleForm.validation.brandMax');
      }

      // 2. Validazione Modello
      if (!trimmedModel) {
        nextErrors.model = t('vehicleForm.validation.modelRequired');
      } else if (trimmedModel.length > 100) {
        nextErrors.model = t('vehicleForm.validation.modelMax');
      }

      // 3. Validazione Anno
      const numericYear = Number(year.trim());
      if (!year.trim()) {
        nextErrors.year = t('vehicleForm.validation.yearRequired');
      } else if (
        !Number.isInteger(numericYear) ||
        numericYear < MIN_YEAR ||
        numericYear > currentYear
      ) {
        nextErrors.year = t('vehicleForm.validation.yearInvalid', { min: MIN_YEAR, max: currentYear });
      }

      // 4. Validazione Targa
      if (!cleanedPlate) {
        nextErrors.plate = t('vehicleForm.validation.plateRequired');
      } else if (!/^[A-Z0-9 -]+$/.test(cleanedPlate)) {
        nextErrors.plate = t('vehicleForm.validation.plateInvalidChars');
      } else if (!/^[A-Z0-9]/.test(cleanedPlate) || !/[A-Z0-9]$/.test(cleanedPlate)) {
        nextErrors.plate = t('vehicleForm.validation.plateEdgeChars');
      } else if (cleanedPlate.length < 2) {
        nextErrors.plate = t('vehicleForm.validation.plateMin');
      } else if (cleanedPlate.length > 20) {
        nextErrors.plate = t('vehicleForm.validation.plateMax');
      } else {
        // Controllo unicità targa per il medesimo proprietario
        const canonical = getCanonicalPlate(cleanedPlate);
        const isDuplicate = vehicles.some((item) => {
          if (isDetailsMode && item.id === vehicle?.id) return false;
          return getCanonicalPlate(item.plate) === canonical;
        });

        if (isDuplicate) {
          nextErrors.plate = t('vehicleForm.validation.plateDuplicateLocal');
        }
      }
    }

    // 5. Validazione Chilometraggio
    if (!isDetailsMode) {
      if (!cleanedMileage) {
        nextErrors.mileage = t('vehicleForm.validation.mileageRequired');
      } else if (cleanedMileage.includes('-')) {
        nextErrors.mileage = t('vehicleForm.validation.mileageNegative');
      } else if (cleanedMileage.includes('.') || cleanedMileage.includes(',')) {
        nextErrors.mileage = t('vehicleForm.validation.mileageNoDecimals');
      } else if (!/^\d+$/.test(cleanedMileage)) {
        nextErrors.mileage = t('vehicleForm.validation.mileageDigitsOnly');
      } else if (!Number.isSafeInteger(numericMileage) || numericMileage > 2000000) {
        nextErrors.mileage = t('vehicleForm.validation.mileageMax');
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const executeSave = async () => {
      setIsSaving(true);
      try {
        if (isMileageMode && vehicle) {
          await updateVehicle({ ...vehicle, mileage: numericMileage });
        } else if (isDetailsMode && vehicle) {
          await updateVehicle({
            ...vehicle,
            brand: trimmedBrand,
            icon: vehicleIcon,
            model: trimmedModel,
            year: Number(year.trim()),
            plate: cleanedPlate,
          });
        } else {
          await addVehicle({
            brand: trimmedBrand,
            icon: vehicleIcon,
            model: trimmedModel,
            year: Number(year.trim()),
            plate: cleanedPlate,
            mileage: numericMileage,
          });
        }

        navigation.goBack();
      } catch (error) {
        let title = t('vehicleForm.dialogs.saveFailedTitle');
        let message = t('vehicleForm.dialogs.saveFailedFallback');

        if (error instanceof ApiError) {
          if (error.code === 'PRIMARY_VEHICLE_SELECTION_REQUIRED') {
            void refreshPlan();
            setDialog({
              tone: 'info',
              title: t('vehicleForm.dialogs.primaryRequiredTitle'),
              message: t('vehicleForm.dialogs.primaryRequiredMessage'),
              confirmLabel: t('vehicleForm.dialogs.primaryRequiredConfirm'),
              onConfirm: () => {
                setDialog(null);
                navigation.navigate('PrimaryVehicleSelection');
              },
            });
            return;
          }
          if (error.code === 'UPGRADE_REQUIRED') {
            void refreshPlan();
            setDialog({
              tone: 'info',
              title: t('vehicleForm.dialogs.premiumTitle'),
              message: getTranslatedErrorMessage(error, 'vehicleForm.dialogs.premiumMessageFallback'),
              confirmLabel: t('vehicleForm.dialogs.premiumConfirm'),
              cancelLabel: t('vehicleForm.dialogs.premiumCancel'),
              onConfirm: () => {
                setDialog(null);
                openPremiumModal();
              },
            });
            return;
          }

          const isDuplicatePlate =
            error.status === 409 ||
            error.code === 'DUPLICATE_PLATE' ||
            error.code === 'PLATE_ALREADY_EXISTS' ||
            error.fieldErrors?.some(
              (fe) =>
                fe.field === 'plate' &&
                (fe.code.includes('DUPLICATE') || fe.code.includes('EXISTS')),
            ) ||
            error.message.toLowerCase().includes('targa') ||
            error.message.toLowerCase().includes('plate');

          if (isDuplicatePlate) {
            title = t('vehicleForm.dialogs.duplicatePlateTitle');
            message = t('vehicleForm.dialogs.duplicatePlateMessage');
            setErrors((prev) => ({
              ...prev,
              plate: t('vehicleForm.dialogs.duplicatePlateField'),
            }));
          } else if (error.fieldErrors && error.fieldErrors.length > 0) {
            const resolveServerFieldError = (field: string, code: string, rawMessage: string): string => {
              if (i18n.language === 'it' && rawMessage?.trim()) {
                return rawMessage;
              }
              const upperCode = (code || '').toUpperCase();
              const isRequired =
                upperCode.includes('REQUIRED') ||
                upperCode.includes('NOT_BLANK') ||
                upperCode.includes('NOT_NULL') ||
                upperCode.includes('EMPTY');
              const isMaxOrSize = upperCode.includes('MAX') || upperCode.includes('SIZE');

              switch (field) {
                case 'brand':
                  if (isRequired) return t('vehicleForm.validation.brandRequired');
                  if (isMaxOrSize) return t('vehicleForm.validation.brandMax');
                  return t('vehicleForm.validation.brandInvalid');
                case 'model':
                  if (isRequired) return t('vehicleForm.validation.modelRequired');
                  if (isMaxOrSize) return t('vehicleForm.validation.modelMax');
                  return t('vehicleForm.validation.modelInvalid');
                case 'year':
                  if (isRequired) return t('vehicleForm.validation.yearRequired');
                  return t('vehicleForm.validation.yearInvalid', { min: MIN_YEAR, max: currentYear });
                case 'plate':
                  if (upperCode.includes('DUPLICATE') || upperCode.includes('EXISTS')) {
                    return t('vehicleForm.dialogs.duplicatePlateField');
                  }
                  if (isRequired) return t('vehicleForm.validation.plateRequired');
                  if (upperCode.includes('PATTERN')) return t('vehicleForm.validation.plateInvalidChars');
                  if (isMaxOrSize) return t('vehicleForm.validation.plateMax');
                  return t('vehicleForm.validation.plateInvalid');
                case 'mileage':
                  if (isRequired) return t('vehicleForm.validation.mileageRequired');
                  if (upperCode.includes('MIN') || upperCode.includes('POSITIVE')) {
                    return t('vehicleForm.validation.mileageNegative');
                  }
                  if (upperCode.includes('MAX')) return t('vehicleForm.validation.mileageMax');
                  return t('vehicleForm.validation.mileageInvalid');
                default:
                  return '';
              }
            };

            const serverErrors: typeof errors = {};
            error.fieldErrors.forEach((fe) => {
              const resolved = resolveServerFieldError(fe.field, fe.code, fe.message);
              if (!resolved) return;
              if (fe.field === 'brand') serverErrors.brand = resolved;
              if (fe.field === 'model') serverErrors.model = resolved;
              if (fe.field === 'year') serverErrors.year = resolved;
              if (fe.field === 'plate') serverErrors.plate = resolved;
              if (fe.field === 'mileage') serverErrors.mileage = resolved;
            });
            setErrors((prev) => ({ ...prev, ...serverErrors }));
            title = t('vehicleForm.dialogs.invalidDataTitle');
            message = getTranslatedErrorMessage(error, 'vehicleForm.dialogs.invalidDataFallback');
          } else {
            message = getTranslatedErrorMessage(error, 'vehicleForm.dialogs.saveFailedFallback');
          }
        } else {
          message = getTranslatedErrorMessage(error, 'vehicleForm.dialogs.saveFailedFallback');
        }

        setDialog({
          title,
          message,
          tone: 'danger',
        });
      } finally {
        setIsSaving(false);
      }
    };

    if (isMileageMode && vehicle && numericMileage < vehicle.mileage) {
      setDialog({
        title: t('vehicleForm.dialogs.lowerMileageTitle'),
        message: t('vehicleForm.dialogs.lowerMileageMessage', {
          entered: formatMileage(numericMileage),
          current: formatMileage(vehicle.mileage),
        }),
        tone: 'info',
        confirmLabel: t('vehicleForm.dialogs.lowerMileageConfirm'),
        cancelLabel: t('vehicleForm.dialogs.lowerMileageCancel'),
        onConfirm: () => {
          void executeSave();
        },
      });
      return;
    }

    await executeSave();
  };

  return (
    <ScreenShell>
      <View style={styles.formContainer}>
        {/* Intestazione di Contesto */}
        <ScreenContextHeader
          label={screenContextLabel}
          onBack={() => navigation.goBack()}
        />

        <View style={styles.headerBlock}>
          <Text style={styles.eyebrow}>{t('vehicleForm.eyebrow')}</Text>
          <Text style={styles.title}>{screenTitle}</Text>
          <Text style={styles.subtitle}>{screenSubtitle}</Text>
        </View>

        {/* Modalità Chilometraggio: Card valore attuale */}
        {isMileageMode && vehicle ? (
          <View style={styles.currentMileageCard}>
            <View style={styles.mileageIconWrap}>
              <Gauge size={22} color={colors.primary} strokeWidth={2} />
            </View>
            <View style={styles.mileageCopy}>
              <Text style={styles.currentMileageLabel}>{t('vehicleForm.currentMileageLabel')}</Text>
              <Text style={styles.currentMileageValue}>
                {formatMileage(vehicle.mileage)}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Card Principale Form */}
        <View style={styles.formCard}>
          {!isMileageMode ? (
            <>
              {/* Selezione Icona / Tipo di Veicolo */}
              <View style={styles.fieldSection}>
                <Text style={styles.fieldLabel}>{t('vehicleForm.typeLabel')}</Text>
                <View style={styles.iconOptionsGrid}>
                  {vehicleIconOptions.map(({ id, label }) => {
                    const selected = vehicleIcon === id;
                    const translatedLabel = t(`vehicleForm.icons.${id}`, { defaultValue: label });
                    return (
                      <Pressable
                        key={id}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`${translatedLabel}${id === 'car' ? t('vehicleForm.sideViewAccessibilitySuffix') : ''}`}
                        onPress={() => setVehicleIcon(id)}
                        style={({ pressed }) => [
                          styles.iconOption,
                          selected && styles.iconOptionSelected,
                          pressed && styles.iconOptionPressed,
                        ]}
                      >
                        <View style={styles.iconOptionInner}>
                          <VehicleIconView
                            icon={id}
                            size={22}
                            color={selected ? colors.primary : colors.muted}
                            strokeWidth={selected ? 2.2 : 1.8}
                          />
                          <Text
                            style={[
                              styles.iconOptionLabel,
                              selected && styles.iconOptionLabelSelected,
                            ]}
                            numberOfLines={1}
                          >
                            {translatedLabel}
                          </Text>
                        </View>
                        {selected ? (
                          <View style={styles.selectedBadge}>
                            <Check size={10} color={colors.white} strokeWidth={3} />
                          </View>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Marca */}
              <View style={styles.inputWrapper}>
                <TextInput
                  style={styles.input}
                  label={t('vehicleForm.brandLabel')}
                  mode="outlined"
                  value={brand}
                  onChangeText={(val) => {
                    setBrand(val);
                    if (errors.brand) setErrors((prev) => ({ ...prev, brand: undefined }));
                  }}
                  autoCapitalize="words"
                  autoCorrect={false}
                  maxLength={80}
                  returnKeyType="next"
                  error={!!errors.brand}
                  theme={{
                    colors: {
                      primary: colors.primary,
                      background: colors.card,
                      error: colors.danger,
                    },
                  }}
                />
                {errors.brand ? <Text style={styles.errorText}>{errors.brand}</Text> : null}
              </View>

              {/* Modello */}
              <View style={styles.inputWrapper}>
                <TextInput
                  style={styles.input}
                  label={t('vehicleForm.modelLabel')}
                  mode="outlined"
                  value={model}
                  onChangeText={(val) => {
                    setModel(val);
                    if (errors.model) setErrors((prev) => ({ ...prev, model: undefined }));
                  }}
                  autoCapitalize="words"
                  autoCorrect={false}
                  maxLength={100}
                  returnKeyType="next"
                  error={!!errors.model}
                  theme={{
                    colors: {
                      primary: colors.primary,
                      background: colors.card,
                      error: colors.danger,
                    },
                  }}
                />
                {errors.model ? <Text style={styles.errorText}>{errors.model}</Text> : null}
              </View>

              {/* Anno e Targa affiancati su 2 colonne bilanciate */}
              <View style={styles.splitRow}>
                {/* Selettore Anno Guidato */}
                <View style={styles.splitLeft}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      year
                        ? t('vehicleForm.yearAccessibilityValue', { year })
                        : t('vehicleForm.yearAccessibilityEmpty')
                    }
                    onPress={() => setYearPickerVisible(true)}
                    style={({ pressed }) => [
                      styles.yearPickerTrigger,
                      errors.year ? styles.yearPickerTriggerError : null,
                      pressed ? styles.yearPickerTriggerPressed : null,
                    ]}
                  >
                    <View style={styles.yearPickerContent}>
                      <Text style={styles.yearPickerLabel}>{t('vehicleForm.yearLabel')}</Text>
                      <Text
                        style={[
                          styles.yearPickerValue,
                          !year ? styles.yearPickerPlaceholder : null,
                        ]}
                        numberOfLines={1}
                      >
                        {year || t('vehicleForm.yearPlaceholder')}
                      </Text>
                    </View>
                    <CalendarDays
                      size={18}
                      color={errors.year ? colors.danger : colors.muted}
                      strokeWidth={2}
                    />
                  </Pressable>
                  {errors.year ? <Text style={styles.errorText}>{errors.year}</Text> : null}
                </View>

                {/* Targa con normalizzazione e auto-capitalizzazione */}
                <View style={styles.splitRight}>
                  <TextInput
                    style={styles.input}
                    label={t('vehicleForm.plateLabel')}
                    mode="outlined"
                    value={plate}
                    onChangeText={(val) => {
                      const sanitized = val.replace(/[\x00-\x1F\x7F]/g, '').toUpperCase();
                      setPlate(sanitized);
                      if (errors.plate) setErrors((prev) => ({ ...prev, plate: undefined }));
                    }}
                    onBlur={() => {
                      setPlate((current) => current.trim().replace(/\s+/g, ' '));
                    }}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={20}
                    returnKeyType={isDetailsMode ? 'done' : 'next'}
                    error={!!errors.plate}
                    theme={{
                      colors: {
                        primary: colors.primary,
                        background: colors.card,
                        error: colors.danger,
                      },
                    }}
                  />
                  {errors.plate ? <Text style={styles.errorText}>{errors.plate}</Text> : null}
                </View>
              </View>
            </>
          ) : null}

          {/* Chilometraggio (visibile in creazione e in aggiornamento km) */}
          {!isDetailsMode ? (
            <View style={styles.inputWrapper}>
              <TextInput
                style={styles.input}
                label={
                  isMileageMode
                    ? t('vehicleForm.mileageLabelEdit')
                    : t('vehicleForm.mileageLabelCreate')
                }
                mode="outlined"
                value={mileage}
                onChangeText={(val) => {
                  setMileage(val);
                  if (errors.mileage) setErrors((prev) => ({ ...prev, mileage: undefined }));
                }}
                keyboardType="numeric"
                returnKeyType="done"
                error={!!errors.mileage}
                theme={{
                  colors: {
                    primary: colors.primary,
                    background: colors.card,
                    error: colors.danger,
                  },
                }}
              />
              {errors.mileage ? <Text style={styles.errorText}>{errors.mileage}</Text> : null}
            </View>
          ) : null}

          {/* Azioni del form */}
          <View style={styles.actionsBlock}>
            <ActionButton
              title={
                isMileageMode
                  ? t('vehicleForm.saveMileage')
                  : isDetailsMode
                    ? t('vehicleForm.saveEdit')
                    : t('vehicleForm.saveAdd')
              }
              loading={isSaving}
              loadingTitle={t('vehicleForm.saving')}
              onPress={handleSave}
              disabled={isSaving}
              style={styles.mainButton}
            />

            <ActionButton
              title={t('vehicleForm.cancel')}
              variant="secondary"
              disabled={isSaving}
              onPress={() => navigation.goBack()}
              style={styles.cancelButton}
            />
          </View>
        </View>
      </View>

      {/* Modal Selettore Anno */}
      <Modal
        visible={yearPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setYearPickerVisible(false);
          setYearSearch('');
        }}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => {
            setYearPickerVisible(false);
            setYearSearch('');
          }}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {/* Header del Modal */}
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleWrap}>
                <Text style={styles.modalTitle}>{t('vehicleForm.yearModal.title')}</Text>
                <Text style={styles.modalSubtitle}>
                  {t('vehicleForm.yearModal.subtitle', { min: MIN_YEAR, max: currentYear })}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('vehicleForm.yearModal.closeAccessibility')}
                onPress={() => {
                  setYearPickerVisible(false);
                  setYearSearch('');
                }}
                style={styles.modalCloseButton}
              >
                <X size={20} color={colors.muted} />
              </Pressable>
            </View>

            {/* Barra di ricerca rapida anno */}
            <View style={styles.modalSearchWrapper}>
              <Search size={16} color={colors.muted} style={styles.modalSearchIcon} />
              <TextInput
                style={styles.modalSearchInput}
                placeholder={t('vehicleForm.yearModal.searchPlaceholder')}
                placeholderTextColor={colors.muted}
                value={yearSearch}
                onChangeText={setYearSearch}
                keyboardType="number-pad"
                maxLength={4}
                mode="flat"
                underlineColor="transparent"
                activeUnderlineColor="transparent"
                theme={{
                  colors: {
                    background: 'transparent',
                    text: colors.text,
                    primary: colors.primary,
                  },
                }}
              />
              {yearSearch ? (
                <Pressable onPress={() => setYearSearch('')} style={styles.modalSearchClear}>
                  <X size={14} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>

            {/* Lista anni con scorrimento rapido ed efficiente */}
            <FlatList
              data={visibleYears}
              keyExtractor={(item) => String(item)}
              initialNumToRender={18}
              maxToRenderPerBatch={24}
              windowSize={7}
              getItemLayout={(_, index) => ({
                length: 48,
                offset: 48 * index,
                index,
              })}
              contentContainerStyle={styles.yearListContent}
              renderItem={({ item }) => {
                const isSelected = String(item) === year;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => handleSelectYear(item)}
                    style={({ pressed }) => [
                      styles.yearItem,
                      isSelected && styles.yearItemSelected,
                      pressed && styles.yearItemPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.yearItemText,
                        isSelected && styles.yearItemTextSelected,
                      ]}
                    >
                      {item}
                    </Text>
                    {isSelected ? (
                      <View style={styles.yearItemBadge}>
                        <Check size={14} color={colors.white} strokeWidth={2.8} />
                      </View>
                    ) : null}
                  </Pressable>
                );
              }}
              ListEmptyComponent={
                <View style={styles.yearListEmpty}>
                  <Text style={styles.yearListEmptyText}>{t('vehicleForm.yearModal.empty')}</Text>
                </View>
              }
            />

            {/* Pulsante Annulla footer */}
            <View style={styles.modalFooter}>
              <ActionButton
                title={t('vehicleForm.yearModal.close')}
                variant="secondary"
                onPress={() => {
                  setYearPickerVisible(false);
                  setYearSearch('');
                }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Dialog Modale per Errori / Avvisi */}
      <AppDialog
        visible={dialog !== null}
        title={dialog?.title ?? ''}
        message={dialog?.message ?? ''}
        tone={dialog?.tone}
        confirmLabel={dialog?.confirmLabel}
        cancelLabel={dialog?.cancelLabel}
        onConfirm={dialog?.onConfirm}
        onCancel={dialog?.onCancel}
        onDismiss={() => {
          const dismissCb = dialog?.onDismiss;
          setDialog(null);
          dismissCb?.();
        }}
      />
    </ScreenShell>
  );
};

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    formContainer: {
      alignSelf: 'center',
      maxWidth: 520,
      width: '100%',
    },
    headerBlock: {
      marginBottom: appSpacing.lg,
      marginTop: appSpacing.xs,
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
      fontSize: 26,
      lineHeight: 32,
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
    currentMileageCard: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      padding: appSpacing.md,
      marginBottom: appSpacing.md,
      gap: appSpacing.md,
      ...appShadows.subtle,
    },
    mileageIconWrap: {
      width: 44,
      height: 44,
      borderRadius: appRadius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    mileageCopy: {
      flex: 1,
    },
    currentMileageLabel: {
      color: colors.muted,
      fontSize: 11,
      fontFamily: 'Manrope_600SemiBold',
    },
    currentMileageValue: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '800',
      fontFamily: 'Manrope_800ExtraBold',
      marginTop: 2,
    },
    formCard: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.lg,
      borderWidth: 1,
      padding: appSpacing.md,
      ...appShadows.subtle,
    },
    fieldSection: {
      marginBottom: appSpacing.sm,
    },
    fieldLabel: {
      ...appTypography.eyebrow,
      color: colors.muted,
      fontSize: 11,
      letterSpacing: 0.8,
      marginBottom: appSpacing.xs,
    },
    iconOptionsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: appSpacing.xs,
      justifyContent: 'space-between',
      marginBottom: appSpacing.xs,
    },
    iconOption: {
      alignItems: 'center',
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.md,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 66,
      width: '31%',
      position: 'relative',
    },
    iconOptionInner: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconOptionSelected: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
      borderWidth: 1.5,
    },
    iconOptionPressed: {
      opacity: 0.82,
    },
    iconOptionLabel: {
      color: colors.muted,
      fontFamily: 'Manrope_600SemiBold',
      fontSize: 10,
      marginTop: 4,
    },
    iconOptionLabelSelected: {
      color: colors.primary,
      fontFamily: 'Manrope_700Bold',
    },
    selectedBadge: {
      position: 'absolute',
      top: 4,
      right: 4,
      width: 16,
      height: 16,
      borderRadius: appRadius.full,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inputWrapper: {
      marginBottom: appSpacing.sm,
    },
    input: {
      backgroundColor: colors.card,
    },
    splitRow: {
      flexDirection: 'row',
      gap: appSpacing.sm,
      marginBottom: appSpacing.sm,
    },
    splitLeft: {
      flex: 4,
    },
    splitRight: {
      flex: 6,
    },
    yearPickerTrigger: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: 4,
      borderWidth: 1,
      minHeight: 52,
      paddingHorizontal: appSpacing.sm + 2,
      paddingVertical: 6,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 6,
    },
    yearPickerTriggerError: {
      borderColor: colors.danger,
    },
    yearPickerTriggerPressed: {
      backgroundColor: colors.primarySoft,
    },
    yearPickerContent: {
      flex: 1,
      justifyContent: 'center',
    },
    yearPickerLabel: {
      fontSize: 10,
      color: colors.muted,
      fontFamily: 'Manrope_600SemiBold',
      marginBottom: 1,
    },
    yearPickerValue: {
      fontSize: 15,
      color: colors.text,
      fontFamily: 'Manrope_600SemiBold',
    },
    yearPickerPlaceholder: {
      color: colors.muted,
      fontFamily: 'Manrope_400Regular',
      fontSize: 14,
    },
    errorText: {
      color: colors.danger,
      fontSize: 11,
      fontFamily: 'Manrope_600SemiBold',
      marginTop: 3,
      marginLeft: 4,
    },
    actionsBlock: {
      marginTop: appSpacing.sm,
      gap: appSpacing.xs,
    },
    mainButton: {
      marginTop: 2,
    },
    cancelButton: {
      marginTop: 0,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.55)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: appSpacing.md,
    },
    modalCard: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: appRadius.xl,
      borderWidth: 1,
      width: '100%',
      maxWidth: 380,
      maxHeight: '80%',
      padding: appSpacing.md,
      ...appShadows.card,
      elevation: 6,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      marginBottom: appSpacing.sm,
    },
    modalTitleWrap: {
      flex: 1,
      marginRight: appSpacing.xs,
    },
    modalTitle: {
      ...appTypography.title,
      fontSize: 18,
      fontWeight: '800',
      color: colors.text,
    },
    modalSubtitle: {
      ...appTypography.caption,
      color: colors.muted,
      marginTop: 2,
    },
    modalCloseButton: {
      padding: appSpacing.xs,
      borderRadius: appRadius.full,
    },
    modalSearchWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.background,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: appRadius.md,
      paddingHorizontal: appSpacing.sm,
      marginBottom: appSpacing.sm,
      height: 42,
    },
    modalSearchIcon: {
      marginRight: appSpacing.xs,
    },
    modalSearchInput: {
      flex: 1,
      height: 40,
      fontSize: 14,
      paddingHorizontal: 0,
    },
    modalSearchClear: {
      padding: 4,
    },
    yearListContent: {
      paddingVertical: 2,
    },
    yearItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: 48,
      paddingHorizontal: appSpacing.md,
      borderRadius: appRadius.md,
      marginVertical: 1,
    },
    yearItemSelected: {
      backgroundColor: colors.primarySoft,
    },
    yearItemPressed: {
      opacity: 0.7,
    },
    yearItemText: {
      ...appTypography.body,
      fontSize: 16,
      color: colors.text,
      fontFamily: 'Manrope_600SemiBold',
    },
    yearItemTextSelected: {
      color: colors.primary,
      fontFamily: 'Manrope_800ExtraBold',
    },
    yearItemBadge: {
      width: 22,
      height: 22,
      borderRadius: appRadius.full,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    yearListEmpty: {
      paddingVertical: appSpacing.xl,
      alignItems: 'center',
    },
    yearListEmptyText: {
      ...appTypography.body,
      color: colors.muted,
      fontSize: 13,
    },
    modalFooter: {
      marginTop: appSpacing.sm,
      borderTopColor: colors.border,
      borderTopWidth: 1,
      paddingTop: appSpacing.xs,
    },
  });
