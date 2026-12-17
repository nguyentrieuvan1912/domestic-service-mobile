import { useBottomTabSpacing } from '@/components/common/TabImageIcon';
import { remoteImageSource } from '@/utils/image-source';
import React, { useState, useEffect } from 'react';
import { StaffConnectionStatus } from '@/components/staff/StaffConnectionStatus';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandColors } from '@/constants/theme';
import { IconSymbol } from '@/components/common/IconSymbol';
import { StaffBottomNav } from '@/components/staff/StaffBottomNav';
import { StaffService } from '@/data/staffService';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { StaffCapabilitySection } from '@/components/staff/StaffCapabilitySection';
import { EmptyState } from '@/components/common/EmptyState';
import { ReviewPhotoStrip } from '@/components/common/ReviewPhotoStrip';

type DetailSection = 'badges' | 'skills' | 'reviews';

const PAGE_COPY: Record<DetailSection, { title: string; description: string }> = {
  badges: { title: 'Huy hiệu khen ngợi', description: 'Những điểm mạnh được khách hàng ghi nhận.' },
  skills: { title: 'Năng lực được xác nhận', description: 'Xem phạm vi, hiệu lực và điều kiện nhận dịch vụ của bạn.' },
  reviews: { title: 'Nhận xét từ khách hàng', description: 'Các phản hồi gần đây giúp bạn theo dõi chất lượng phục vụ.' },
};



export default function StaffAccountDetailsScreen() {
  const { height: bottomTabHeight } = useBottomTabSpacing();
  const { colors } = useAppTheme();
  const router = useRouter(); const [, render] = useState(0);
  useEffect(() => StaffService.subscribe(() => render(x=>x+1)), []);
  const { currentUser, currentStaff } = useAuth();
  const { section: rawSection, capabilityId } = useLocalSearchParams<{ section?: string; capabilityId?: string | string[] }>();
  const section: DetailSection = rawSection === 'skills' || rawSection === 'reviews' ? rawSection : 'badges';
  const page = PAGE_COPY[section];
  const reviews = currentStaff && currentUser?.role === 'STAFF' ? StaffService.getStaffReviews(currentStaff.id) : [];
  const tags = new Map<string,number>(); reviews.forEach(r=>r.tags?.forEach(tag=>tags.set(tag,(tags.get(tag)||0)+1)));
  const BADGES = [...tags].map(([label,count])=>({icon:'⭐',label,count}));
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else if (capabilityId) router.replace({ pathname: '/staff/account-details', params: { section: 'skills' } });
    else router.replace('/staff/profile');
  };
  if (!currentStaff || currentUser?.role !== 'STAFF' || currentStaff.userId !== currentUser.id) return <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
    <EmptyState icon="shield" title="Vui lòng đăng nhập tài khoản nhân viên" description="Đăng nhập để xem thông tin của bạn." actionText="Đăng nhập" onAction={() => router.push('/auth/login')} />
    <Pressable style={styles.backButton} onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)')} accessibilityLabel="Quay lại"><IconSymbol name="back" size={24} /></Pressable>
  </SafeAreaView>;

  return <View style={styles.root}>
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Pressable onPress={goBack} style={[styles.backButton, { backgroundColor: colors.surfaceMuted }]} accessibilityLabel="Quay lại"><IconSymbol name="back" size={24} color={colors.text} /></Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>{page.title}</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingBottom: styles.content.paddingBottom + bottomTabHeight }]}>
        <StaffConnectionStatus />
        <Text style={[styles.description, { color: colors.textSecondary }]}>{page.description}</Text>

        {section === 'badges' && <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {BADGES.map((badge) => <View key={badge.label} style={[styles.badgeRow, { borderBottomColor: colors.divider }]}>
            <View style={[styles.badgeIcon, { backgroundColor: colors.accentBg }]}><IconSymbol name={badge.icon} size={20} /></View>
            <View style={styles.detailCopy}><Text style={[styles.detailTitle, { color: colors.text }]}>{badge.label}</Text><Text style={[styles.detailSub, { color: colors.textMuted }]}>Được khách hàng khen {badge.count} lần</Text></View>
            <Text style={[styles.badgeCount, { color: colors.accentText }]}>{badge.count}</Text>
          </View>)}
        </View>}

        {section === 'skills' && (Array.isArray(capabilityId)
          ? <EmptyState icon="warning" title="Không thể mở năng lực" description="Liên kết năng lực không hợp lệ." actionText="Về danh sách" onAction={() => router.replace({ pathname: '/staff/account-details', params: { section: 'skills' } })} />
          : <StaffCapabilitySection key={currentUser.id + ':' + (capabilityId ?? '')} capabilityId={capabilityId} />)}

        {section === 'reviews' && <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {reviews.map((review) => <View key={review.id} style={[styles.reviewItem, { borderBottomColor: colors.divider }]}>
            <View style={styles.reviewTop}>
              <Image source={remoteImageSource(review.customerAvatar || undefined)} style={styles.reviewerAvatar} />
              <View style={styles.detailCopy}><Text style={[styles.detailTitle, { color: colors.text }]}>{review.customerName}</Text><Text style={[styles.reviewDate, { color: colors.textMuted }]}>{review.createdAt.split('T')[0]}</Text></View>
              <Text style={styles.rating}>{'★'.repeat(review.rating)}<Text style={[styles.emptyStars, { color: colors.border }]}>{'★'.repeat(5 - review.rating)}</Text></Text>
            </View>
            <Text style={[styles.reviewComment, { color: colors.textSecondary }]}>{review.comment}</Text>
            <ReviewPhotoStrip images={review.images} size={60} />
          </View>)}
        </View>}
      </ScrollView>
    </SafeAreaView>
    <StaffBottomNav activeTab="profile" />
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  screen: { flex: 1 },
  header: { height: 60, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  backButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: BrandColors.gray900, fontSize: 17, fontWeight: '900' },
  headerSpacer: { width: 36 },
  content: { padding: 16, gap: 12, paddingBottom: 24 },
  description: { color: BrandColors.gray500, fontSize: 12, lineHeight: 18 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' },
  badgeRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  badgeIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' },
  badgeEmoji: { fontSize: 20 },
  detailCopy: { flex: 1 },
  detailTitle: { color: BrandColors.gray900, fontSize: 13, fontWeight: '900' },
  detailSub: { color: BrandColors.gray500, fontSize: 11, marginTop: 3 },
  badgeCount: { color: '#047857', fontSize: 16, fontWeight: '900' },
  reviewItem: { padding: 14, gap: 9, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  reviewTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reviewerAvatar: { width: 38, height: 38, borderRadius: 19 },
  reviewDate: { color: BrandColors.gray400, fontSize: 10, marginTop: 2 },
  rating: { color: '#F59E0B', fontSize: 12, letterSpacing: 1 },
  emptyStars: { color: '#E2E8F0' },
  reviewComment: { color: BrandColors.gray700, fontSize: 12, lineHeight: 18 },
});
