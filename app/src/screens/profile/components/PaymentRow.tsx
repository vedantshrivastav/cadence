import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { config } from '@/config';
import { paymentsService } from '@/services/payments';
import { colors, type Colors, instrumentColors, size, spacing } from '@/theme';
import type { Payment } from '@/types/api';
import { formatRupees } from '@/utils/money';
import { capitalize } from '@/utils/text';
import { formatDate } from '@/utils/time';

const STATUS: Record<Payment['status'], { label: string; color: keyof Colors }> = {
  paid: { label: 'Paid', color: 'success' },
  failed: { label: 'Failed', color: 'danger' },
  created: { label: 'Pending', color: 'muted' },
};

/** Instrument dot, plan and date on the left; amount and status in one right-aligned column. */
export function PaymentRow({ payment }: { payment: Payment }) {
  const status = STATUS[payment.status];
  const date = new Date(payment.paidAt ?? payment.createdAt);
  const [opening, setOpening] = useState(false);
  const openReceipt = async () => {
    setOpening(true);
    try {
      const { path } = await paymentsService.receiptLink(payment._id);
      await Linking.openURL(`${config.apiUrl}${path}`);
    } catch (e) {
      Alert.alert('Could not open receipt', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setOpening(false);
    }
  };
  const method = payment.method && payment.method.length <= 3 ? payment.method.toUpperCase() : capitalize(payment.method ?? '');

  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: instrumentColors[payment.instrument] }]} />
      <View style={styles.flex}>
        <AppText variant="bodyMedium" numberOfLines={1}>
          {capitalize(payment.instrument)} · {payment.plan?.name ?? 'Plan'}
        </AppText>
        <AppText variant="caption" color="muted">
          {formatDate(date)}
          {method ? ` · ${method}` : ''}
        </AppText>
      </View>
      <View style={styles.right}>
        <AppText variant="figure">{formatRupees(payment.amountPaise)}</AppText>
        <View style={styles.line}>
          <AppText variant="caption" color={status.color}>
            {status.label}
          </AppText>
          {payment.status === 'paid' ? (
            <Pressable
              onPress={openReceipt}
              disabled={opening}
              hitSlop={spacing.sm}
              accessibilityRole="button"
              accessibilityLabel="Open PDF receipt"
              accessibilityState={{ busy: opening }}
            >
              {opening ? (
                <ActivityIndicator size="small" color={colors.muted} />
              ) : (
                <AppText variant="caption" color="primary" style={styles.link}>
                  Receipt
                </AppText>
              )}
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  dot: { width: size.dot, height: size.dot, borderRadius: size.dot / 2 },
  flex: { flex: 1 },
  right: { alignItems: 'flex-end' },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  link: { textDecorationLine: 'underline' },
});
