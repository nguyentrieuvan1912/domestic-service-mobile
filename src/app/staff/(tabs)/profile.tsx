import { useBottomTabSpacing } from '@/components/common/TabImageIcon';
import { useFocusEffect } from 'expo-router';
import { remoteImageSource } from '@/utils/image-source';
import { StaffConnectionStatus } from '@/components/staff/StaffConnectionStatus';
import { EmptyState } from '@/components/common/EmptyState';
import React, { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import {
  Alert,
  AppState,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandColors, BorderRadius, Spacing } from '@/constants/theme';
import { IconSymbol } from '@/components/common/IconSymbol';
import { AppearanceModal } from '@/components/common/AppearanceModal';
import { useAuth } from '@/context/AuthContext';
import { themeModeLabel, useAppTheme } from '@/context/ThemeContext';
import { StaffRepository } from '@/data/connectedStaffRepository';
import { StaffService } from '@/data/staffService';
import { useStaffCapabilities } from '@/hooks/use-staff-capabilities';


export default function StaffProfileScreen() {
  const { currentStaff, refreshProfile } = useAuth();
  useFocusEffect(useCallback(() => { void refreshProfile().catch(() => undefined); }, [refreshProfile]));
  const router = useRouter();
  if (!currentStaff) return <SafeAreaView style={{ flex: 1 }}><EmptyState icon="user" title="Vui lòng đăng nhập nhân viên" actionText="Đăng nhập" onAction={() => router.replace('/auth/login')} /></SafeAreaView>;
  return <StaffProfileContent key={currentStaff.id} />;
}
function StaffProfileContent() {
  const { height: bottomTabHeight } = useBottomTabSpacing();
  'use no memo'; // Mutable repository reads follow the subscribed revision.
  const router = useRouter();
  const { currentStaff, logout } = useAuth();
  const { colors, mode, preset } = useAppTheme();
  const [showAppearanceModal, setShowAppearanceModal] = useState(false);
  const capabilityResource = useStaffCapabilities();
  const revision = useSyncExternalStore(StaffRepository.subscribe, StaffRepository.getStoreRevision, StaffRepository.getStoreRevision);
  const [reviewsError, setReviewsError] = useState('');
  const staffKey = currentStaff?.id;
  useFocusEffect(useCallback(() => {
    if (!staffKey) return;
    let active = true, inFlight = false;
    const refresh = async () => {
      if (!active || inFlight || AppState.currentState !== 'active') return;
      inFlight = true;
      try { await StaffRepository.refreshReviews(); if (active) setReviewsError(''); }
      catch { if (active) setReviewsError('Chưa cập nhật được đánh giá mới. Hệ thống đang thử lại.'); }
      finally { inFlight = false; }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    const foreground = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { active = false; clearInterval(timer); foreground.remove(); };
  }, [staffKey]));
  const performance = useMemo(() => capabilityResource.actor && staffKey ? {
    profile: StaffService.getOperationalProfile(staffKey),
    reviews: StaffService.getStaffReviews(staffKey),
    completedJobs: StaffService.getCompletedJobs(staffKey),
  } : null, [capabilityResource.actor, staffKey, revision]);
  if (!capabilityResource.actor || !currentStaff || !performance) return <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
    <EmptyState icon="shield" title="Vui lòng đăng nhập tài khoản nhân viên" description="Đăng nhập để xem hồ sơ và năng lực của bạn." actionText="Đăng nhập" onAction={() => router.push('/auth/login')} />
  </SafeAreaView>;
  const staffId = currentStaff.id;
  const { profile, reviews: staffReviews, completedJobs } = performance;

  const staff = currentStaff;

  const staffCode = currentStaff?.id
    ? `NV-${currentStaff.id.replace('staff-', '').padStart(3, '0')}`
    : 'NV-001';

  const handleLogout = () => {
    Alert.alert('Đăng xuất', 'Bạn có chắc chắn muốn đăng xuất tài khoản đối tác?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: () => {
          void logout().catch(() => Alert.alert('Đăng xuất', 'Đã thoát trên ứng dụng; chưa kết nối được backend để thu hồi phiên.'));
          router.replace('/auth/login');
        },
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <StaffConnectionStatus />
        {!!reviewsError && <Text accessibilityRole="alert" style={{ color: colors.textMuted, padding: Spacing.three }}>{reviewsError}</Text>}
        {/* Top Header */}
        <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Hồ sơ & Đánh giá</Text>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.content, { paddingBottom: styles.content.paddingBottom + bottomTabHeight }]}
        >
          {/* Staff Hero Identity Card */}
          <Pressable
            style={[styles.identityCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => router.push('/staff/personal-info')}
          >
            <View style={styles.identityTop}>
              <Image source={remoteImageSource(staff.avatar)} style={styles.avatar} />
              <View style={styles.identityInfo}>
                <View style={styles.nameRow}>
                  <Text style={[styles.staffName, { color: colors.text }]}>{staff.fullName}</Text>
                  <View style={[styles.badgeVerified, { backgroundColor: staff.isVerified ? colors.accentBg : colors.surfaceMuted }]}>
                    <Text style={[styles.badgeVerifiedText, { color: staff.isVerified ? colors.accentText : colors.textSecondary }]}>{staff.isVerified ? 'Hồ sơ đã xác minh' : 'Hồ sơ chưa xác minh'}</Text>
                  </View>
                </View>
                <Text style={[styles.staffMeta, { color: colors.textMuted }]}>Mã NV: {staffCode} • {staff.experienceYears} năm kinh nghiệm</Text>
                <Text style={[styles.staffContact, { color: colors.textSecondary }]}>📞 {staff.phone}</Text>
              </View>
            </View>

            <View style={[styles.identityDivider, { backgroundColor: colors.divider }]} />

            {/* Performance KPI Grid */}
            <View style={styles.kpiGrid}>
              <View style={styles.kpiItem}>
                <View style={styles.kpiStarRow}>
                  <Text style={[styles.kpiValue, { color: colors.text }]}>{profile.reviewCount ? profile.rating.toFixed(2) : staff.initialRating?.toFixed(2) ?? '—'}</Text>
                  <Text style={styles.kpiStar}>★</Text>
                </View>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>{!profile.reviewCount && staff.initialRating != null ? 'Điểm ban đầu' : `${profile.reviewCount} đánh giá`}</Text>
              </View>

              <View style={styles.kpiItem}>
                <Text style={[styles.kpiValue, { color: colors.text }]}>{profile.completionRate}%</Text>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Tỷ lệ hoàn thành</Text>
              </View>

              <View style={styles.kpiItem}>
                <Text style={[styles.kpiValue, { color: colors.text }]}>{profile.reviewCount ? Math.round(staffReviews.filter(r=>r.rating===5).length/profile.reviewCount*100)+'%' : '—'}</Text>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Hài lòng 5★</Text>
              </View>

              <View style={styles.kpiItem}>
                <Text style={[styles.kpiValue, { color: colors.text }]}>{completedJobs.length}</Text>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Ca thành công</Text>
              </View>
            </View>
            <View style={[styles.editProfileHint, { borderTopColor: colors.divider }]}>
              <Text style={[styles.editProfileHintText, { color: colors.accentText }]}>Chạm để xem và cập nhật thông tin cá nhân</Text>
              <Text style={[styles.editProfileHintArrow, { color: colors.accentText }]}>›</Text>
            </View>
          </Pressable>

          <Pressable style={[styles.scheduleCard, { backgroundColor: colors.accentBg, borderColor: colors.accentBorder }]} accessibilityRole="button"
            accessibilityLabel="Đăng ký lịch làm việc"
            onPress={() => router.push('/staff/availability')}>
            <View style={styles.scheduleHeading}>
              <View style={[styles.scheduleIcon, { backgroundColor: colors.isDark ? '#047857' : '#D1FAE5' }]}><IconSymbol name="calendar" size={25} color={colors.isDark ? '#ECFDF5' : '#047857'} /></View>
              <View style={styles.scheduleHeadingCopy}>
                <Text style={[styles.scheduleStep, { color: colors.accentText }]}>BƯỚC 1 • TRƯỚC KHI NHẬN VIỆC</Text>
                <Text style={[styles.scheduleTitle, { color: colors.isDark ? '#ECFDF5' : '#064E3B' }]}>Đăng ký lịch làm việc</Text>
              </View>
            </View>
            <Text style={[styles.scheduleDescription, { color: colors.isDark ? '#A7F3D0' : '#065F46' }]}>Đăng ký đầy đủ lịch tuần để được xét nhận công việc phù hợp.</Text>
            <View style={styles.scheduleAction}><Text style={styles.scheduleActionText}>Đăng ký / cập nhật lịch</Text><IconSymbol name="chevronRight" size={18} color="#FFFFFF" /></View>
          </Pressable>

          {/* Account Utilities / Switch Role */}
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.cardSectionTitle, { color: colors.text }]}>Cài đặt & Tiện ích</Text>

            <Pressable style={[styles.utilityRow, { borderBottomColor: colors.divider }]} accessibilityRole="button" onPress={() => router.push('/staff/areas')}>
              <View style={[styles.utilityIconWrap, { backgroundColor: colors.accentBg }]}><IconSymbol name="location" size={18} color={colors.accentText} /></View>
              <View style={styles.utilityCopy}><Text style={[styles.utilityTitle, { color: colors.text }]}>Quản lý khu vực hoạt động</Text><Text style={[styles.utilitySubtitle, { color: colors.textMuted }]}>Chọn phường, xã bạn có thể đến nhận việc</Text></View>
              <Text style={[styles.utilityArrow, { color: colors.textMuted }]}>›</Text>
            </Pressable>

            <Pressable style={[styles.utilityRow, { borderBottomColor: colors.divider }]} accessibilityRole="button" onPress={() => setShowAppearanceModal(true)}>
              <View style={[styles.utilityIconWrap, { backgroundColor: colors.accentBg }]}><IconSymbol name="sparkle" size={18} color={preset.swatch} /></View>
              <View style={styles.utilityCopy}>
                <Text style={[styles.utilityTitle, { color: colors.text }]}>Giao diện & Màu nền</Text>
                <Text style={[styles.utilitySubtitle, { color: colors.textMuted }]}>{themeModeLabel(mode)} • {preset.label}</Text>
              </View>
              <View style={[styles.appearanceSwatchDot, { backgroundColor: preset.swatch, borderColor: colors.border }]} />
              <Text style={[styles.utilityArrow, { color: colors.textMuted }]}>›</Text>
            </Pressable>

            <Pressable style={[styles.utilityRow, { borderBottomColor: colors.divider }]} onPress={() => router.push('/staff/account-details?section=badges' as never)}>
              <View style={[styles.utilityIconWrap, { backgroundColor: colors.accentBg }]}><IconSymbol name="award" size={18} color="#D97706" /></View>
              <View style={styles.utilityCopy}><Text style={[styles.utilityTitle, { color: colors.text }]}>Huy hiệu khen ngợi</Text><Text style={[styles.utilitySubtitle, { color: colors.textMuted }]}>Các điểm mạnh từ khách hàng</Text></View>
              <Text style={[styles.utilityArrow, { color: colors.textMuted }]}>›</Text>
            </Pressable>

            <Pressable style={[styles.utilityRow, { borderBottomColor: colors.divider }]} onPress={() => router.push({ pathname: '/staff/account-details', params: { section: 'skills' } })}>
              <View style={[styles.utilityIconWrap, { backgroundColor: colors.accentBg }]}><IconSymbol name="success" size={18} color={colors.accentText} /></View>
              <View style={styles.utilityCopy}><Text style={[styles.utilityTitle, { color: colors.text }]}>Năng lực được xác nhận</Text><Text style={[styles.utilitySubtitle, { color: colors.textMuted }]}>{capabilityResource.status === 'READY' && capabilityResource.data
                ? `${capabilityResource.data.eligibleCount} / ${capabilityResource.data.capabilities.length} năng lực còn hiệu lực để nhận dịch vụ`
                : capabilityResource.status === 'ERROR' ? 'Chưa tải được năng lực • Chạm để thử lại' : 'Đang tải năng lực…'}</Text></View>
              <Text style={[styles.utilityArrow, { color: colors.textMuted }]}>›</Text>
            </Pressable>

            <Pressable style={[styles.utilityRow, { borderBottomColor: colors.divider }]} onPress={() => router.push('/staff/account-details?section=reviews' as never)}>
              <View style={[styles.utilityIconWrap, { backgroundColor: colors.accentBg }]}><IconSymbol name="message" size={18} color="#2563EB" /></View>
              <View style={styles.utilityCopy}><Text style={[styles.utilityTitle, { color: colors.text }]}>Nhận xét từ khách hàng</Text><Text style={[styles.utilitySubtitle, { color: colors.textMuted }]}>Xem 4 nhận xét gần đây</Text></View>
              <Text style={[styles.utilityArrow, { color: colors.textMuted }]}>›</Text>
            </Pressable>

            <Pressable
              style={[styles.utilityRow, { borderBottomWidth: 0 }]}
              onPress={() =>
                Alert.alert(
                  'Hồ sơ pháp lý & Chứng nhận',
                  'Chưa có thông tin chứng nhận pháp lý chi tiết được cấp quyền xem. Liên hệ người phụ trách hồ sơ qua kênh công ty đã cấp để được hỗ trợ.'
                )
              }
            >
              <View style={[styles.utilityIconWrap, { backgroundColor: colors.accentBg }]}>
                <IconSymbol name="shield" size={18} color="#0369A1" />
              </View>
              <Text style={[styles.utilityTitle, { color: colors.text }]}>Chứng nhận nghiệp vụ & Pháp lý</Text>
              <Text style={[styles.utilityArrow, { color: colors.textMuted }]}>›</Text>
            </Pressable>
          </View>

          <Pressable
            style={[styles.utilityRow, { borderBottomWidth: 0 }]}
            accessibilityRole="button"
            onPress={() => router.push('/account/change-password')}>
            <View style={[styles.utilityIconWrap, { backgroundColor: colors.accentBg }]}>
              <IconSymbol name="lock" size={18} color={colors.accentText} />
            </View>
            <Text style={[styles.utilityTitle, { color: colors.text }]}>Đổi mật khẩu</Text>
            <Text style={[styles.utilityArrow, { color: colors.textMuted }]}>›</Text>
          </Pressable>

          {/* Prominent Logout Button */}
          <Pressable
            style={[styles.logoutButton, { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder }]}
            onPress={handleLogout}
            android_ripple={{ color: colors.dangerBorder }}
          >
            <View style={[styles.logoutIconWrap, { backgroundColor: colors.isDark ? '#7F1D1D' : '#FEE2E2' }]}>
              <IconSymbol name="close" size={18} color={colors.dangerText} />
            </View>
            <View style={styles.logoutTextWrap}>
              <Text style={[styles.logoutTitle, { color: colors.dangerText }]}>Đăng xuất tài khoản</Text>
              <Text style={[styles.logoutSubtitle, { color: colors.isDark ? '#FECACA' : '#991B1B' }]}>Thoát phiên làm việc của đối tác</Text>
            </View>
            <Text style={[styles.logoutArrow, { color: colors.dangerText }]}>→</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>

      <AppearanceModal
        visible={showAppearanceModal}
        onClose={() => setShowAppearanceModal(false)}
      />

      {/* Staff Bottom Nav */}
    </View>
  );
}

const styles = StyleSheet.create({
  scheduleCard: { backgroundColor: '#ECFDF5', borderWidth: 2, borderColor: '#34D399', borderRadius: 20, padding: 16, gap: 13 },
  scheduleHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scheduleIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#D1FAE5' },
  scheduleHeadingCopy: { flex: 1, gap: 5 },
  scheduleStep: { color: '#047857', fontWeight: '800', fontSize: 10, letterSpacing: 0.5 },
  scheduleTitle: { color: '#064E3B', fontWeight: '800', fontSize: 20 },
  scheduleDescription: { color: '#065F46', fontSize: 13, lineHeight: 20 },
  scheduleAction: { backgroundColor: '#047857', borderRadius: 12, padding: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  scheduleActionText: { flex: 1, fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  screen: { flex: 1 },
  safeArea: { flex: 1 },

  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitle: { fontSize: 20, fontWeight: '900', color: BrandColors.gray900 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },

  content: { padding: 16, gap: 14, paddingBottom: 24 },

  identityCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 3,
  },
  identityTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, borderColor: '#10B981' },
  identityInfo: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  staffName: { fontSize: 17, fontWeight: '900', color: BrandColors.gray900 },
  badgeVerified: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeVerifiedText: { color: '#047857', fontSize: 10, fontWeight: '800' },
  staffMeta: { fontSize: 12, color: BrandColors.gray500, marginTop: 3 },
  staffContact: { fontSize: 12, color: BrandColors.gray600, marginTop: 2 },
  identityDivider: { height: 1, backgroundColor: '#F1F5F9', marginVertical: 14 },

  kpiGrid: { flexDirection: 'row', justifyContent: 'space-between' },
  kpiItem: { flex: 1, alignItems: 'center' },
  kpiStarRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  kpiValue: { fontSize: 16, fontWeight: '900', color: BrandColors.gray900 },
  kpiStar: { color: '#F59E0B', fontSize: 16, fontWeight: '900' },
  kpiLabel: { fontSize: 10, color: BrandColors.gray500, marginTop: 2, textAlign: 'center' },
  editProfileHint: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  editProfileHintText: { color: '#047857', fontSize: 11, fontWeight: '800' },
  editProfileHintArrow: { color: '#047857', fontSize: 20, lineHeight: 20 },

  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  cardSectionTitle: { fontSize: 14, fontWeight: '900', color: BrandColors.gray900 },

  praiseWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  praiseBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  praiseIcon: { fontSize: 13 },
  praiseLabel: { fontSize: 12, fontWeight: '700', color: '#166534' },
  praiseCount: { fontSize: 11, color: '#15803D', fontWeight: '800' },

  skillsWrap: { gap: 8 },
  skillItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 10,
  },
  skillCheck: { color: '#047857', fontSize: 14, fontWeight: '900' },
  skillTitle: { fontSize: 13, fontWeight: '700', color: BrandColors.gray800 },

  reviewHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reviewCount: { fontSize: 12, color: BrandColors.gray500 },
  noReviews: { fontSize: 12, color: BrandColors.gray500, fontStyle: 'italic' },
  reviewItem: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 6,
  },
  reviewTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reviewerAvatar: { width: 34, height: 34, borderRadius: 17 },
  reviewerName: { fontSize: 13, fontWeight: '800', color: BrandColors.gray900 },
  reviewDate: { fontSize: 10, color: BrandColors.gray400 },
  starsRow: { flexDirection: 'row' },
  starIcon: { fontSize: 12 },
  reviewComment: { fontSize: 12, color: BrandColors.gray700, lineHeight: 18 },

  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  utilityIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  utilityTitle: { flex: 1, fontSize: 13, fontWeight: '800', color: BrandColors.gray800 },
  utilityCopy: { flex: 1 },
  utilitySubtitle: { color: BrandColors.gray500, fontSize: 11, marginTop: 2 },
  utilityArrow: { fontSize: 18, color: BrandColors.gray400 },
  appearanceSwatchDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5 },

  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FECACA',
    borderRadius: 16,
    padding: 15,
    marginTop: 4,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  logoutIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutTextWrap: { flex: 1 },
  logoutTitle: { fontSize: 15, fontWeight: '900', color: '#DC2626' },
  logoutSubtitle: { fontSize: 11, color: '#991B1B', marginTop: 2, fontWeight: '600' },
  logoutArrow: { fontSize: 18, fontWeight: '900', color: '#DC2626' },
});
