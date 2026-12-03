import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CircleAlert, Sparkles, Trash2, X } from 'lucide-react-native';
import { ActionButton } from './ActionButton';
import { AppColors, appRadius, appSpacing } from '../../theme/theme';
import { useAppColors } from '../../theme/ThemeContext';

export type AppDialogOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'error' | 'danger' | 'info' | 'success';
  onConfirm?: () => void;
  onCancel?: () => void;
  onDismiss?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  showCloseButton?: boolean;
};

type AppDialogProps = AppDialogOptions & {
  visible: boolean;
  onDismiss: () => void;
};

export const AppDialog: React.FC<AppDialogProps> = ({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  tone = 'error',
  onDismiss,
  onConfirm,
  onCancel,
  secondaryLabel,
  onSecondary,
  showCloseButton = true,
}) => {
  const { t } = useTranslation();
  const colors = useAppColors();
  const styles = createStyles(colors);
  const resolvedConfirmLabel = confirmLabel ?? t('common.close');
  const Icon = tone === 'danger' ? Trash2 : tone === 'info' || tone === 'success' ? Sparkles : CircleAlert;

  const handleConfirm = () => {
    onDismiss();
    onConfirm?.();
  };

  const handleCancel = () => {
    onDismiss();
    onCancel?.();
  };

  return (
    <Modal
      animationType="fade"
      transparent
      visible={visible}
      onRequestClose={handleCancel}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.closeWindow')}
          onPress={handleCancel}
          style={StyleSheet.absoluteFill}
        />
        <View accessibilityRole="alert" style={styles.card}>
          {showCloseButton && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.closeWindow')}
              onPress={handleCancel}
              style={styles.closeButton}
              hitSlop={14}
            >
              <X size={20} color={colors.text} />
            </Pressable>
          )}

          <View style={[styles.iconWrap, tone === 'danger' && styles.dangerIconWrap, tone === 'success' && styles.successIconWrap]}>
            <Icon size={22} color={tone === 'danger' ? colors.dangerStrong : tone === 'success' ? colors.success : colors.primary} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          <View style={styles.actions}>
            {secondaryLabel && onSecondary ? (
              <View style={styles.verticalActions}>
                <ActionButton
                  title={resolvedConfirmLabel}
                  variant={tone === 'danger' ? 'danger' : 'primary'}
                  onPress={handleConfirm}
                  style={styles.fullWidthAction}
                />
                <ActionButton
                  title={secondaryLabel}
                  variant="secondary"
                  onPress={() => {
                    onDismiss();
                    onSecondary();
                  }}
                  style={styles.fullWidthAction}
                />
                {cancelLabel ? (
                  <ActionButton
                    title={cancelLabel}
                    variant="secondary"
                    onPress={handleCancel}
                    style={styles.fullWidthAction}
                  />
                ) : null}
              </View>
            ) : onConfirm ? (
              <>
                <ActionButton
                  title={cancelLabel ?? t('common.cancel')}
                  variant="secondary"
                  onPress={handleCancel}
                  style={styles.actionButton}
                />
                <ActionButton
                  title={resolvedConfirmLabel}
                  variant={tone === 'danger' ? 'danger' : 'primary'}
                  onPress={handleConfirm}
                  style={styles.actionButton}
                />
              </>
            ) : (
              <ActionButton
                title={resolvedConfirmLabel}
                variant={tone === 'danger' ? 'danger' : 'primary'}
                onPress={handleCancel}
                style={styles.singleAction}
              />
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  backdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
    flex: 1,
    justifyContent: 'center',
    padding: appSpacing.md,
  },
  card: {
    alignSelf: 'center',
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: appRadius.lg,
    borderWidth: 1,
    maxWidth: 420,
    padding: appSpacing.lg,
    position: 'relative',
    width: '100%',
  },
  closeButton: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    height: 36,
    justifyContent: 'center',
    position: 'absolute',
    right: appSpacing.md,
    top: appSpacing.md,
    width: 36,
    zIndex: 20,
  },
  iconWrap: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: appRadius.md,
    height: 48,
    justifyContent: 'center',
    marginBottom: appSpacing.md,
    width: 48,
  },
  dangerIconWrap: {
    backgroundColor: `${colors.dangerStrong}22`,
  },
  successIconWrap: {
    backgroundColor: `${colors.success}1E`,
  },
  title: {
    color: colors.text,
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 19,
  },
  message: {
    color: colors.muted,
    fontFamily: 'Manrope_500Medium',
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
  },
  actions: {
    flexDirection: 'row',
    gap: appSpacing.sm,
    justifyContent: 'flex-end',
    marginTop: appSpacing.lg,
  },
  verticalActions: {
    width: '100%',
    gap: appSpacing.sm,
  },
  fullWidthAction: {
    width: '100%',
  },
  actionButton: {
    flex: 1,
  },
  singleAction: {
    alignSelf: 'flex-end',
    minWidth: 110,
  },
});
