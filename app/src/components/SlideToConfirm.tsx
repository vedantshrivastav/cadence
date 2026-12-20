import { ChevronsRight } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  type LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  View,
} from 'react-native';
import HapticFeedback from 'react-native-haptic-feedback';

import { AppText } from '@/components/AppText';
import { colors, motion, radius, size, spacing } from '@/theme';

interface Props {
  /** Shown in the track, e.g. "Slide to pay ₹1,999". */
  label: string;
  onConfirm: () => void;
  disabled?: boolean;
  /** Keeps the knob at the end with a spinner (payment in progress). Springs back when it turns false. */
  busy?: boolean;
}

/** Inset between the track edge and the knob. */
const INSET = spacing.xs;
const HEIGHT = size.controlFeature;
const KNOB = HEIGHT - INSET * 2;
/** Share of the track the knob must pass for a release to count. */
const CONFIRM_AT = 0.85;

/**
 * A slide-to-confirm control for payments: drag the off-white knob across the slate track.
 * Let go early and it springs back; reach the end and it confirms with a haptic tick.
 * Screen-reader users get a plain "activate" action instead of the drag.
 */
export function SlideToConfirm({ label, onConfirm, disabled = false, busy = false }: Props) {
  const x = useRef(new Animated.Value(0)).current;
  const [trackWidth, setTrackWidth] = useState(0);
  const maxX = Math.max(trackWidth - KNOB - INSET * 2, 0);

  // The pan handlers are created once, so they read the latest props through a ref.
  const latest = useRef({ maxX, disabled, busy, onConfirm });
  latest.current = { maxX, disabled, busy, onConfirm };

  const springBack = () =>
    Animated.spring(x, { toValue: 0, useNativeDriver: true, speed: 14, bounciness: 6 }).start();

  const confirm = () => {
    Animated.timing(x, {
      toValue: latest.current.maxX,
      duration: motion.fast,
      easing: motion.easing,
      useNativeDriver: true,
    }).start();
    HapticFeedback.trigger('notificationSuccess', { enableVibrateFallback: true });
    latest.current.onConfirm();
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !latest.current.disabled && !latest.current.busy,
      onMoveShouldSetPanResponder: (_, g) =>
        !latest.current.disabled && !latest.current.busy && Math.abs(g.dx) > Math.abs(g.dy),
      // Don't let the screen's scroll view steal the drag halfway through.
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => x.setValue(Math.min(Math.max(g.dx, 0), latest.current.maxX)),
      onPanResponderRelease: (_, g) => {
        const { maxX: max } = latest.current;
        if (max > 0 && g.dx >= max * CONFIRM_AT) confirm();
        else if (Math.abs(g.dx) < 4) nudge(); // a tap: show that it slides
        else springBack();
      },
      onPanResponderTerminate: () => springBack(),
    }),
  ).current;

  /** On tap, the knob peeks right and back to hint at the gesture. */
  function nudge() {
    Animated.sequence([
      Animated.timing(x, { toValue: KNOB * 0.6, duration: motion.base, easing: motion.easing, useNativeDriver: true }),
      Animated.spring(x, { toValue: 0, useNativeDriver: true, speed: 14, bounciness: 8 }),
    ]).start();
  }

  // Payment finished, failed or was cancelled → return to the start.
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy) springBack();
    wasBusy.current = busy;
    // springBack only touches the stable Animated.Value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  const onLayout = (e: LayoutChangeEvent) => setTrackWidth(e.nativeEvent.layout.width);

  // The fill trails the knob: its right edge sits on the knob's right edge.
  const fillShift = Animated.add(x, INSET * 2 + KNOB - trackWidth);
  const labelOpacity = busy
    ? 1
    : x.interpolate({ inputRange: [0, Math.max(maxX * 0.5, 1)], outputRange: [1, 0], extrapolate: 'clamp' });

  return (
    <View
      onLayout={onLayout}
      style={[styles.track, disabled && styles.disabled]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={disabled ? undefined : 'Double tap to confirm'}
      accessibilityState={{ disabled, busy }}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={e => {
        if (e.nativeEvent.actionName === 'activate' && !disabled && !busy) confirm();
      }}
    >
      {trackWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[styles.fill, { width: trackWidth, transform: [{ translateX: fillShift }] }]}
        />
      )}

      <Animated.View pointerEvents="none" style={[styles.labelBox, { opacity: labelOpacity }]}>
        <AppText variant="bodyMedium" color={disabled ? 'muted' : 'text'} numberOfLines={1}>
          {label}
        </AppText>
      </Animated.View>

      <Animated.View {...pan.panHandlers} style={[styles.knob, { transform: [{ translateX: x }] }]}>
        {busy ? (
          <ActivityIndicator color={colors.onPrimary} />
        ) : (
          <ChevronsRight color={colors.onPrimary} size={size.icon} strokeWidth={1.75} />
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: HEIGHT,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  disabled: { opacity: 0.5 },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.track,
  },
  // Centred in the space right of the knob, so the label never sits under it.
  labelBox: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: KNOB + INSET * 2,
    paddingRight: spacing.md,
  },
  knob: {
    position: 'absolute',
    left: INSET,
    width: KNOB,
    height: KNOB,
    // Nested radius: outer radius minus the inset.
    borderRadius: Math.max(radius.md - INSET, 4),
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
