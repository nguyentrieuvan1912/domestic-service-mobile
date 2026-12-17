import { useId } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { IconSymbol } from './IconSymbol';
import { formatVND } from './Badge';
import type { Promotion } from '@/types/service';

type Props = {
  promotion: Promotion; selected?: boolean; busy?: boolean; issue?: string;
  onPress?: () => void; onDetail?: () => void; actionLabel?: string;
};

/** The SVG cutouts stay transparent over the page gradient, including on native. */
export function VoucherTicket({ promotion: p, selected = false, busy = false, issue = '', onPress, onDetail, actionLabel }: Props) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const h = onDetail || issue ? 120 : 108;
  const shape = `M11 1H78A7 7 0 0 0 92 1H329Q339 1 339 11V${h - 11}Q339 ${h - 1} 329 ${h - 1}H92A7 7 0 0 0 78 ${h - 1}H11Q1 ${h - 1} 1 ${h - 11}V11Q1 1 11 1Z`;
  const percentage = p.discountType === 'PERCENTAGE';
  const value = percentage ? `${p.discountValue}%` : formatVND(p.discountValue);
  const scopeText = p.serviceIds?.length ? `Áp dụng ${p.serviceIds.length} dịch vụ` : 'Tất cả dịch vụ';
  const minText = p.minimumBookingAmount > 0 ? `Đơn từ ${formatVND(p.minimumBookingAmount)}` : 'Không đơn tối thiểu';
  const expiryText = new Date(p.endDate).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return <View style={[styles.ticket, { height: h }, busy && styles.busy]}>
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox={`0 0 340 ${h}`} preserveAspectRatio="none">
        <Defs><ClipPath id={`voucherClip${id}`}><Path d={shape} /></ClipPath>
          <LinearGradient id={`voucherInk${id}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0" stopColor={issue ? '#74837D' : '#007C59'} /><Stop offset="1" stopColor={issue ? '#9EADA5' : '#00B681'} />
          </LinearGradient>
        </Defs>
        <G clipPath={`url(#voucherClip${id})`}>
          <Rect width="340" height={h} fill={selected ? '#F1FFF7' : '#FFFFFF'} />
          <Rect width="85" height={h} fill={`url(#voucherInk${id})`} />
          <Circle cx="10" cy="14" r="28" fill="#fff" opacity="0.07" /><Circle cx="76" cy={h - 10} r="26" fill="#fff" opacity="0.09" />
          <Line x1="85" y1="12" x2="85" y2={h - 12} stroke={selected ? '#8AD6B7' : '#D4E6DD'} strokeWidth="1.2" strokeDasharray="3 4" />
        </G>
        <Path d={shape} fill="none" stroke={selected ? '#00A674' : '#C8DFD3'} strokeWidth={selected ? 2 : 1.2} />
      </Svg>
    </View>
    <Pressable accessibilityRole={onPress ? 'button' : undefined}
    accessibilityLabel={`${selected ? 'Bỏ' : 'Chọn'} mã ${p.code}`}
    accessibilityHint={issue ? 'Xem điều kiện và lý do mã chưa áp dụng được cho đơn này.' : 'Chạm vào thẻ để chọn mã giảm giá. Nút xem chi tiết mở điều kiện áp dụng.'}
    accessibilityState={{ selected, disabled: busy || !onPress }} disabled={busy || !onPress} onPress={onPress}
    style={({ pressed }) => [styles.surface, pressed && styles.pressed]}>

      <View pointerEvents="none" style={styles.visual}>
    <View pointerEvents="none" style={styles.stub}>
      <IconSymbol name="ticket" size={16} color="#FFFFFF" />
      <Text style={styles.overline}>GIẢM</Text>
      <Text style={[styles.value, !percentage && styles.fixedValue]} adjustsFontSizeToFit numberOfLines={1}>{value}</Text>
      <Text style={styles.stubLabel}>VOUCHER</Text>
    </View>
    <View style={styles.body}>
      <View style={styles.header}><Text style={styles.code} numberOfLines={1}>{p.code}</Text>
        <View style={[styles.radio, selected && styles.checked]}>{selected && <IconSymbol name="check" size={11} color="#fff" />}</View>
      </View>
      <Text style={styles.name} numberOfLines={1}>{p.name || p.description}</Text>
      <View pointerEvents="none" style={styles.terms}>
        <Text style={styles.scope} numberOfLines={1}>{scopeText}</Text>
        <Text style={styles.meta} numberOfLines={1}>{minText} · HSD: {expiryText}</Text>
      </View>
      {!!issue && <Text style={styles.issue} numberOfLines={1}>{issue}</Text>}
      <View style={styles.footer}>
        {onDetail && <View style={styles.detailSpace} />}
        <Text style={[styles.action, !!issue && styles.unavailable]}>{selected ? 'Đã chọn' : actionLabel || (issue ? 'Xem điều kiện' : 'Chạm để chọn')}</Text>
      </View>
    </View>
      </View>
    </Pressable>
    {onDetail && <Pressable accessibilityRole="button" accessibilityLabel={`Xem chi tiết mã ${p.code}`} hitSlop={6}
      onPress={event => { event.stopPropagation(); onDetail(); }} style={[styles.detail, styles.detailOverlay]}>
      <Text style={styles.detailText}>Xem chi tiết</Text><IconSymbol name="chevronRight" size={11} color="#00845E" />
    </Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  ticket: { width: '100%' }, surface: { flex: 1 }, visual: { flex: 1, flexDirection: 'row' }, pressed: { opacity: 0.84 }, busy: { opacity: 0.65 },
  stub: { width: '25%', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, gap: 2 },
  overline: { color: '#D6FFEC', fontSize: 8.5, fontWeight: '700', letterSpacing: 1.6 },
  value: { color: '#fff', fontSize: 20, fontWeight: '900', letterSpacing: -0.6 }, fixedValue: { fontSize: 13 },
  stubLabel: { color: '#DDFFF0', fontSize: 8, fontWeight: '700', letterSpacing: 1 },
  body: { flex: 1, paddingHorizontal: 11, paddingVertical: 8, gap: 2 }, header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  code: { flex: 1, fontSize: 13.5, fontWeight: '800', letterSpacing: 0.5, color: '#123D2E', lineHeight: 17 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.3, borderColor: '#C6D8CF', alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: '#009E70', borderColor: '#009E70' },
  name: { color: '#243E34', fontSize: 12, fontWeight: '600', lineHeight: 15 },
  terms: { gap: 1 }, scope: { color: '#00845E', fontSize: 10.5, lineHeight: 14, fontWeight: '600' }, meta: { color: '#6B7D73', fontSize: 10, lineHeight: 13 },
  issue: { color: '#A45D17', fontSize: 10, lineHeight: 13 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 'auto', paddingTop: 2 },
  detailSpace: { width: 76, height: 18 }, detailOverlay: { position: 'absolute', left: '25%', marginLeft: 11, bottom: 7, zIndex: 1 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 18 }, detailText: { color: '#00845E', fontWeight: '700', fontSize: 10 },
  action: { color: '#00845E', fontSize: 10.5, fontWeight: '700' }, unavailable: { color: '#A45D17' },
});
