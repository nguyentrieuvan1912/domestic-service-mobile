import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BrandColors } from '@/constants/theme';
import { IconSymbol } from './IconSymbol';

interface Props {
  icon: string;
  label: string;
  onPress: () => void;
  tone?: 'accept' | 'end';
  disabled?: boolean;
  selected?: boolean;
}

export function BookingCallControl({ icon, label, onPress, tone, disabled, selected }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.control, (pressed || disabled) && styles.dimmed]}
    >
      <View style={[
        styles.circle,
        tone === 'accept' && styles.accept,
        tone === 'end' && styles.end,
        selected && styles.selected,
      ]}>
        <IconSymbol name={icon} size={30} color={selected ? BrandColors.primaryDark : BrandColors.white} />
      </View>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

export const callControlStyles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  error: { color: '#FEE2E2', textAlign: 'center', marginBottom: 18 },
});

const styles = StyleSheet.create({
  control: { flex: 1, maxWidth: 112, alignItems: 'center', gap: 10 },
  dimmed: { opacity: 0.55 },
  circle: {
    height: 68, width: 68, borderRadius: 34, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FFFFFF24', borderWidth: 1, borderColor: '#FFFFFF35',
  },
  accept: { backgroundColor: BrandColors.primary },
  end: { backgroundColor: BrandColors.danger },
  selected: { backgroundColor: BrandColors.primaryLight },
  label: { color: BrandColors.white, fontSize: 13, fontWeight: '600', textAlign: 'center' },
});
