import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CheckSquare, Square } from 'lucide-react-native';
import {
  PRIVACY_POLICY_URL,
  TERMS_OF_SERVICE_URL,
  openLegalUrl,
} from '../../constants/legal';
import { AppColors, appSpacing, appTypography } from '../../theme/theme';
import { useAppColors } from '../../theme/ThemeContext';

export type LegalConsentsFieldProps = {
  acceptedTerms: boolean;
  acceptedPrivacy: boolean;
  onToggleTerms: () => void;
  onTogglePrivacy: () => void;
  termsError?: string;
  privacyError?: string;
  disabled?: boolean;
};

export const LegalConsentsField: React.FC<LegalConsentsFieldProps> = ({
  acceptedTerms,
  acceptedPrivacy,
  onToggleTerms,
  onTogglePrivacy,
  termsError,
  privacyError,
  disabled = false,
}) => {
  const { t } = useTranslation();
  const colors = useAppColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.container}>
      <View style={styles.itemBlock}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={t('auth.legalConsents.termsAccessibility')}
          accessibilityState={{ checked: acceptedTerms, disabled }}
          disabled={disabled}
          onPress={onToggleTerms}
          style={styles.row}
        >
          <View style={styles.checkboxWrap}>
            {acceptedTerms ? (
              <CheckSquare size={18} color={colors.primary} strokeWidth={2.2} />
            ) : (
              <Square
                size={18}
                color={termsError ? colors.danger : colors.muted}
                strokeWidth={2}
              />
            )}
          </View>
          <Text style={styles.label}>
            {t('auth.legalConsents.termsPrefix')}{' '}
            <Text
              accessibilityRole="link"
              style={styles.link}
              onPress={() => {
                void openLegalUrl(TERMS_OF_SERVICE_URL);
              }}
            >
              {t('auth.legalConsents.termsLink')}
            </Text>
          </Text>
        </Pressable>
        {termsError ? <Text style={styles.errorText}>{termsError}</Text> : null}
      </View>

      <View style={styles.itemBlock}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={t('auth.legalConsents.privacyAccessibility')}
          accessibilityState={{ checked: acceptedPrivacy, disabled }}
          disabled={disabled}
          onPress={onTogglePrivacy}
          style={styles.row}
        >
          <View style={styles.checkboxWrap}>
            {acceptedPrivacy ? (
              <CheckSquare size={18} color={colors.primary} strokeWidth={2.2} />
            ) : (
              <Square
                size={18}
                color={privacyError ? colors.danger : colors.muted}
                strokeWidth={2}
              />
            )}
          </View>
          <Text style={styles.label}>
            {t('auth.legalConsents.privacyPrefix')}
            <Text
              accessibilityRole="link"
              style={styles.link}
              onPress={() => {
                void openLegalUrl(PRIVACY_POLICY_URL);
              }}
            >
              {t('auth.legalConsents.privacyLink')}
            </Text>
          </Text>
        </Pressable>
        {privacyError ? <Text style={styles.errorText}>{privacyError}</Text> : null}
      </View>
    </View>
  );
};

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    container: {
      gap: 6,
      marginTop: 2,
      marginBottom: appSpacing.xs,
    },
    itemBlock: {
      gap: 2,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: appSpacing.xs,
      paddingVertical: 2,
    },
    checkboxWrap: {
      width: 20,
      height: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    label: {
      ...appTypography.caption,
      flex: 1,
      fontSize: 12.5,
      lineHeight: 17,
      color: colors.text,
      fontFamily: 'Manrope_500Medium',
    },
    link: {
      color: colors.primary,
      textDecorationLine: 'underline',
      fontFamily: 'Manrope_600SemiBold',
    },
    errorText: {
      ...appTypography.caption,
      color: colors.danger,
      fontSize: 11.5,
      lineHeight: 15,
      marginLeft: 28,
    },
  });
