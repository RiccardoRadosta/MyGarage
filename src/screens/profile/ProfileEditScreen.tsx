import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { TextInput } from 'react-native-paper';
import { ActionButton } from '../../components/common/ActionButton';
import { AppDialog, AppDialogOptions } from '../../components/common/AppDialog';
import { ScreenContextHeader } from '../../components/common/ScreenContextHeader';
import { ScreenShell } from '../../components/common/ScreenShell';
import { useApp } from '../../store/AppContext';
import { AppColors, appRadius, appSpacing } from '../../theme/theme';
import { useAppColors } from '../../theme/ThemeContext';
import { getTranslatedErrorMessage } from '../../i18n';

type Props = NativeStackScreenProps<any>;

export const ProfileEditScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const { user, updateProfile } = useApp();
  const colors = useAppColors();
  const styles = createStyles(colors);
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [dialog, setDialog] = useState<AppDialogOptions | null>(null);

  const handleSave = async () => {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || trimmedName.length > 100) {
      setDialog({
        title: t('profileEdit.errors.invalidNameTitle'),
        message: t('profileEdit.errors.invalidNameMessage'),
      });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || trimmedEmail.length > 255) {
      setDialog({
        title: t('profileEdit.errors.invalidEmailTitle'),
        message: t('profileEdit.errors.invalidEmailMessage'),
      });
      return;
    }

    setIsSaving(true);
    try {
      await updateProfile(trimmedName, trimmedEmail);
      navigation.goBack();
    } catch (error) {
      setDialog({
        title: t('profileEdit.errors.failedTitle'),
        message: getTranslatedErrorMessage(error),
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ScreenShell>
      <ScreenContextHeader label={t('profileEdit.contextLabel')} onBack={() => navigation.goBack()} />
      <Text style={styles.eyebrow}>{t('profileEdit.eyebrow')}</Text>
      <Text style={styles.title}>{t('profileEdit.title')}</Text>
      <Text style={styles.subtitle}>{t('profileEdit.subtitle')}</Text>

      <View style={styles.formCard}>
        <TextInput
          label={t('profileEdit.nameLabel')}
          mode="outlined"
          value={name}
          onChangeText={setName}
          maxLength={100}
          editable={!isSaving}
          style={styles.input}
        />
        <TextInput
          label={t('profileEdit.emailLabel')}
          mode="outlined"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={255}
          editable={!isSaving}
          style={styles.input}
        />
        <ActionButton
          title={t('profileEdit.saveCta')}
          loading={isSaving}
          loadingTitle={t('profileEdit.saving')}
          onPress={handleSave}
          style={styles.actionButton}
        />
        <ActionButton
          title={t('common.cancel')}
          variant="secondary"
          disabled={isSaving}
          onPress={() => navigation.goBack()}
          style={styles.actionButton}
        />
      </View>
      <AppDialog
        visible={dialog !== null}
        title={dialog?.title ?? ''}
        message={dialog?.message ?? ''}
        onDismiss={() => setDialog(null)}
      />
    </ScreenShell>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  eyebrow: {
    color: colors.primary,
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 10,
    marginTop: appSpacing.sm,
  },
  title: {
    color: colors.text,
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 26,
    marginTop: 3,
  },
  subtitle: {
    color: colors.muted,
    fontFamily: 'Manrope_500Medium',
    fontSize: 13,
    marginBottom: appSpacing.lg,
    marginTop: 4,
  },
  formCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: appRadius.md,
    borderWidth: 1,
    padding: appSpacing.md,
  },
  input: {
    marginBottom: appSpacing.sm,
  },
  actionButton: {
    marginTop: appSpacing.sm,
  },
});
