import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BrandColors, BorderRadius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { IconSymbol } from '@/components/common/IconSymbol';
import { EmptyState } from '@/components/common/EmptyState';
import { StaffMatchingRepository } from '@/data/connectedStaffRepository';
import { matchingEmptyKind, selectMatchingItems, STAFF_MATCHING_POLICY } from '@/data/staffMatchingRules';
import { displayDate, displayTime, localDate, bookingWorkMinutes } from '@/data/staffAvailabilityRules';
import type { MatchingFilter, MatchingOpportunity, MatchingSort } from '@/types/staff-matching';
import type { AcceptedAssignment } from '@/data/staffRepository';
import type { useStaffMatching } from '@/hooks/use-staff-matching';
import { StaffBookingCancellation } from '@/components/staff/StaffBookingCancellation';

type MatchingState = ReturnType<typeof useStaffMatching>;
export const DEFAULT_MATCH_FILTER: MatchingFilter = { query: '', district: 'Tất cả', sort: STAFF_MATCHING_POLICY.defaultSort };
export function MatchingSortPicker({ value, onChange }: { value: MatchingSort; onChange: (value: MatchingSort) => void }) {
  const { colors } = useAppTheme();
  return <View style={styles.row}><Text style={[styles.sub, { color: colors.textSecondary }]}>Sắp xếp:</Text>{(['RECOMMENDED', 'START_TIME', 'INCOME'] as const).map(sort => <Pressable key={sort} accessibilityRole="button" accessibilityState={{ selected: value === sort }} onPress={() => onChange(sort)} style={[styles.chip, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, value === sort && styles.selected]}><Text style={value === sort ? styles.light : [styles.link, { color: colors.accentText }]}>{{ RECOMMENDED: 'Phù hợp', START_TIME: 'Giờ bắt đầu', INCOME: 'Thu nhập' }[sort]}</Text></Pressable>)}</View>;
}
export function opportunityTime(job: Pick<MatchingOpportunity, 'startsAt' | 'endsAt'>): string {
  if (!Number.isFinite(Date.parse(job.startsAt)) || !Number.isFinite(Date.parse(job.endsAt))) return 'Chưa có giờ hợp lệ';
  return `${displayDate(localDate(job.startsAt))} • ${displayTime(job.startsAt)}–${displayTime(job.endsAt)} • ${(bookingWorkMinutes(job) / 60).toLocaleString('vi-VN')} giờ`;
}
export function StaffMatchingList({ matching, filter = DEFAULT_MATCH_FILTER, limit, onResetFilters, onClaimed }: {
  matching: MatchingState; filter?: MatchingFilter; limit?: number; onResetFilters?: () => void; onClaimed?: (assignment: AcceptedAssignment) => void;
}) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [claimingId, setClaimingId] = useState<string>();
  const [claimError, setClaimError] = useState('');
  const claimRequest = useRef<AbortController | null>(null);
  const [cancelId, setCancelId] = useState<string>();
  const { actor, key, status, data, retry } = matching;
  useEffect(() => {
    setClaimingId(undefined);
    setClaimError('');
    return () => {
      claimRequest.current?.abort();
      claimRequest.current = null;
    };
  }, [key]);
  const claim = async (id: string) => {
    if (!actor || claimRequest.current) return;
    const request = new AbortController();
    claimRequest.current = request;
    setClaimingId(id);
    setClaimError('');
    try {
      const result = await StaffMatchingRepository.claim(actor, id, request.signal);
      if (request.signal.aborted) return;
      if (!result.success) {
        setClaimError(result.reason);
        return;
      }
      if (onClaimed) onClaimed(result.assignment);
      else router.push({ pathname: '/staff/job-detail', params: { id: result.assignment.id } });
    } catch (error) {
      if (!request.signal.aborted) setClaimError(error instanceof Error ? error.message : 'Chưa nhận được ca.');
    } finally {
      if (claimRequest.current === request) {
        claimRequest.current = null;
        setClaimingId(undefined);
      }
    }
  };
  if (!actor) return <EmptyState icon="shield" title="Vui lòng đăng nhập nhân viên" actionText="Đăng nhập" onAction={() => router.replace('/auth/login')} />;
  if (status === 'LOADING') return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}><ActivityIndicator color={BrandColors.primary} /><Text style={[styles.body, { color: colors.textSecondary }]}>Đang kiểm tra việc phù hợp…</Text></View>;
  if (status === 'ERROR' || !data) return <EmptyState icon="warning" title="Chưa tải được việc phù hợp" description={matching.error} actionText="Thử lại" onAction={retry} />;
  const items = selectMatchingItems(data, filter);
  const noInvitations = filter.mode === 'A' && !data.items.some(item => item.opportunity.mode === 'A');
  const kind = matchingEmptyKind(data, !!filter.query || filter.district !== 'Tất cả' || !!filter.serviceId || !!filter.date);
  const empty = {
    INACTIVE: ['Tài khoản chưa được nhận việc', 'Liên hệ người phụ trách hồ sơ để kiểm tra trạng thái.', 'Xem hồ sơ'],
    OFFLINE: ['Bạn đang tạm nghỉ', 'Bật nhận việc để xem ca phù hợp. Ca đã nhận vẫn có trong tab Sắp tới.', 'Bật nhận việc'],
    RESTRICTED: ['Đang hạn chế nhận việc', 'Xem điều kiện và lý do trong Năng lực được xác nhận.', 'Xem điều kiện'],
    NO_CAPABILITY: ['Chưa có năng lực còn hiệu lực', 'Năng lực cần được Admin xác nhận trước khi nhận dịch vụ.', 'Xem năng lực'],
    NO_SCHEDULE: ['Chưa đăng ký lịch rảnh', 'Đăng ký lịch tuần để kiểm tra việc phù hợp.', 'Đăng ký lịch'],
    NO_JOBS: ['Chưa có ca mở', 'Hiện chưa có vị trí mở để nhận. Bạn có thể tải lại sau.', 'Tải lại'],
    NO_MATCH: ['Chưa có ca phù hợp', 'Các ca hiện tại chưa đáp ứng năng lực, khu vực hoặc lịch đã lưu của bạn.', 'Xem lịch làm'],
    FILTERED: ['Không có ca theo bộ lọc', 'Thử quận khác hoặc xóa từ khóa để xem các ca đủ điều kiện.', 'Xóa bộ lọc'],
  }[kind];
  const emptyAction = () => {
    if (noInvitations) { retry(); return; }
    if (kind === 'OFFLINE') StaffMatchingRepository.setOnline(actor, true);
    else if (kind === 'NO_JOBS') retry();
    else if (kind === 'FILTERED') onResetFilters?.();
    else router.push(kind === 'NO_SCHEDULE' || kind === 'NO_MATCH' ? '/staff/availability' : { pathname: '/staff/account-details', params: { section: 'skills' } });
  };
  return <View style={styles.list}>
    {!!claimError && <Text accessibilityRole="alert" style={[styles.error, { color: colors.dangerText }]}>{claimError}</Text>}
    {items.length === 0 ? <EmptyState icon="calendar" title={noInvitations ? 'Chưa có khách chọn bạn' : empty[0]} description={noInvitations ? 'Lời mời mới sẽ xuất hiện tại đây và trong mục thông báo.' : empty[1]} actionText={noInvitations ? 'Tải lại lời mời' : empty[2]} onAction={emptyAction} /> : <>
      <Text style={[styles.sub, { color: colors.textSecondary }]}>{items.length} ca phù hợp{limit && items.length > limit ? ` • Hiển thị ${limit} ca đầu` : ''}. Thu nhập là ước tính cho một vị trí.</Text>
      {items.slice(0, limit ?? items.length).map(({ opportunity: job, eligibility }) => <View key={job.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.row}><IconSymbol name={job.serviceIcon ?? 'clean'} size={20} color={colors.accentText} /><Text style={[styles.heading, styles.grow, { color: colors.text }]}>{job.serviceName}</Text></View>
        {!!job.packageTitle && <Text style={[styles.heading, { color: colors.text }]}>{job.packageTitle}</Text>}
        <Text style={[styles.body, { color: colors.textSecondary }]}>{opportunityTime(job)}</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          {job.address ? 'Địa chỉ: ' + job.address : 'Khu vực: ' + ([job.district, job.city].filter(Boolean).join(', ') || 'chưa cập nhật')}
        </Text>
        {!!job.relatedServicesText && <Text style={[styles.sub, { color: colors.textMuted }]}>Công việc kèm theo: {job.relatedServicesText}</Text>}
        {!!job.addOnsText && <Text style={[styles.sub, { color: colors.textMuted }]}>Dịch vụ thêm: {job.addOnsText}</Text>}
        {job.totalCustomerPaid != null && <Text style={[styles.body, { color: colors.textSecondary }]}>Tổng tiền đơn: {job.totalCustomerPaid.toLocaleString('vi-VN')}đ{job.paymentMethod === 'CASH' ? ' • Tiền mặt' : ''}</Text>}
        <Text style={[styles.sub, { color: colors.textMuted }]}>{job.mode === 'B' ? 'Nhận vị trí trống' : 'Khách chọn bạn'} • Còn {job.positionsRemaining}/{job.positionsRequired} vị trí</Text>
        <Text style={[styles.income, { color: colors.accentText }]}>{job.incomePendingPolicy ? 'Thu nhập chờ quyết toán' : 'Ước tính ' + job.netIncome.toLocaleString('vi-VN') + 'đ / nhân viên'}</Text>
        {job.distance && <Text style={[styles.sub, { color: colors.textMuted }]}>{job.distance.km} km • {job.distance.source}</Text>}
        {!eligibility.allowed && eligibility.reasons[0] && <Text style={[styles.error, { color: colors.dangerText }]}>{eligibility.reasons[0].message}</Text>}
        <View style={styles.row}>
          <Pressable accessibilityRole="button" style={[styles.secondary, styles.grow, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]} onPress={() => router.push({ pathname: '/staff/job-detail', params: { id: job.id } })}>
            <Text style={[styles.link, { color: colors.accentText }]}>Xem chi tiết</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ busy: claimingId === job.id }}
            disabled={!eligibility.allowed || !!claimingId}
            style={[styles.primary, styles.grow, (!eligibility.allowed || !!claimingId) && styles.disabled]}
            onPress={() => void claim(job.id)}>
            <Text style={styles.light}>{claimingId === job.id ? 'Đang nhận…' : 'Nhận đơn'}</Text>
          </Pressable>
        </View>
        {job.mode === 'A' && <Pressable accessibilityRole="button" disabled={!!claimingId} style={[styles.secondary, { borderColor: colors.dangerBorder }]}
          onPress={() => setCancelId(job.id)}><Text style={[styles.link, { color: colors.dangerText }]}>Hủy đơn</Text></Pressable>}
      </View>)}
    </>}
    <Pressable accessibilityRole="button" style={[styles.secondary, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={retry}><Text style={[styles.link, { color: colors.accentText }]}>Tải lại việc phù hợp</Text></Pressable>
    {cancelId && <StaffBookingCancellation key={cancelId} bookingId={cancelId} staffId={actor.staffId} onClose={() => setCancelId(undefined)} />}
  </View>;
}
const styles = StyleSheet.create({
  list: { gap: Spacing.three }, card: { backgroundColor: BrandColors.white, borderRadius: BorderRadius.lg, padding: Spacing.three, gap: Spacing.two, borderWidth: 1, borderColor: BrandColors.gray200 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two }, grow: { flex: 1 }, heading: { color: BrandColors.gray900, fontSize: 15, fontWeight: '700', lineHeight: 22 },
  body: { color: BrandColors.gray700, fontSize: 14, lineHeight: 21 }, sub: { color: BrandColors.gray500, fontSize: 12, lineHeight: 19 }, income: { color: BrandColors.primaryDark, fontSize: 16, fontWeight: '700' },
  primary: { padding: Spacing.three, borderRadius: BorderRadius.md, backgroundColor: BrandColors.primary }, secondary: { padding: Spacing.three, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: BrandColors.gray300 },
  link: { color: BrandColors.primaryDark, fontWeight: '600', textAlign: 'center' }, light: { color: BrandColors.white, fontWeight: '700', textAlign: 'center' }, chip: { padding: Spacing.two, borderRadius: BorderRadius.md, backgroundColor: BrandColors.gray100 }, selected: { backgroundColor: BrandColors.primary },
  error: { color: BrandColors.danger, fontSize: 13, lineHeight: 20 }, disabled: { opacity: 0.45 },
});
