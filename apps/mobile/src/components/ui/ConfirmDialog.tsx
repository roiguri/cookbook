import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, fontFamilies, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { Button } from './Button';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  inline?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
  confirmTestID?: string;
  cancelTestID?: string;
  children?: React.ReactNode;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'אישור',
  cancelLabel = 'ביטול',
  destructive = false,
  loading = false,
  inline = false,
  onConfirm,
  onCancel,
  testID,
  confirmTestID,
  cancelTestID,
  children,
}: ConfirmDialogProps) {
  const keyboardVisible = useKeyboardVisible();

  const overlay = (
    <KeyboardAvoidingView
      behavior="padding"
      enabled={Platform.OS === 'ios' || keyboardVisible}
      style={styles.overlay}
    >
      <Pressable style={styles.backdrop} onPress={onCancel} />
      <View testID={testID} style={styles.dialog}>
        <Text style={styles.title}>{title}</Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}
        {children}
        <View style={styles.actions}>
          <Button
            label={cancelLabel}
            variant="secondary"
            onPress={onCancel}
            testID={cancelTestID}
            style={styles.actionBtn}
          />
          <Button
            label={confirmLabel}
            variant={destructive ? 'danger' : 'primary'}
            onPress={onConfirm}
            loading={loading}
            testID={confirmTestID}
            style={styles.actionBtn}
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );

  if (inline) {
    if (!visible) return null;
    return <View style={styles.inlineHost}>{overlay}</View>;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
    >
      {overlay}
    </Modal>
  );
}

const styles = StyleSheet.create({
  inlineHost: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
    elevation: 24,
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: statusColors.overlayBackdrop,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.hairline,
    ...shadows.level3,
    gap: spacing.md,
  },
  title: {
    fontSize: typeScale.step2,
    fontFamily: fontFamilies.heading,
    fontWeight: '700',
    color: colors.ink,
    textAlign: 'left',
  },
  message: {
    fontSize: typeScale.step0,
    fontFamily: fontFamilies.body,
    color: colors.ink2,
    lineHeight: 22,
    textAlign: 'left',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  actionBtn: {
    flex: 1,
  },
});
