import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { IconSymbol } from '@/components/common/IconSymbol';
import { RatingStars } from '@/components/common/RatingStars';
import { ReviewPhotoStrip } from '@/components/common/ReviewPhotoStrip';
import { staffView } from '@/hooks/use-booking-detail';
import { usePublicBookingResource } from '@/hooks/use-public-booking-resource';
import type { Staff } from '@/types/user';
import { remoteImageSource } from '@/utils/image-source';
import { staffAge, staffAgeLabel } from '@/utils/staff-profile';

const CARD_WIDTH = 228;
const CARD_GAP = 10;

interface RebookStaffCarouselProps {
  candidates: Record<string, unknown>[];
  excludedStaffId?: string;
  selectedStaffId: string;
  disabled?: boolean;
  onSelect: (staffId: string) => void;
}

interface StaffReview {
  id: number;
  rating: number;
  comment: string;
  images?: string[];
  createdAt: string;
}

export function RebookStaffCarousel({
  candidates,
  excludedStaffId,
  selectedStaffId,
  disabled = false,
  onSelect,
}: RebookStaffCarouselProps) {
  const [inspectedStaff, setInspectedStaff] = useState<Staff | null>(null);

  const staffList = useMemo(
    () =>
      candidates
        .filter(person => !excludedStaffId || String(person.id) !== excludedStaffId)
        .map(staffView),
    [candidates, excludedStaffId],
  );

  const reviewsResource = usePublicBookingResource<StaffReview[]>(
    '/staff/' + (inspectedStaff?.id || '0') + '/reviews',
    !!inspectedStaff?.id,
  );

  if (staffList.length === 0) {
    return (
      <Text style={styles.emptyText}>
        Chưa có nhân viên khác phù hợp. Bạn có thể đổi giờ hoặc để hệ thống ghép.
      </Text>
    );
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.headerRow}>
        <Text style={styles.countText}>Có {staffList.length} nhân viên phù hợp</Text>
        {staffList.length > 1 && <Text style={styles.swipeHint}>Vuốt ngang để xem thêm ›</Text>}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={CARD_WIDTH + CARD_GAP}
        snapToAlignment="start"
        contentContainerStyle={styles.carouselContent}
      >
        {staffList.map(staff => {
          const isSelected = selectedStaffId === staff.id;
          const age = staffAge(staff);
          const tags = (staff.competencies.length > 0 ? staff.competencies : staff.specialties || []).slice(0, 2);

          return (
            <Pressable
              key={staff.id}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected, disabled }}
              accessibilityLabel={`Chọn nhân viên ${staff.fullName}`}
              onPress={() => onSelect(staff.id)}
              style={[
                styles.staffCard,
                isSelected && styles.staffCardSelected,
                disabled && styles.disabledCard,
              ]}
            >
              {/* Top row: Avatar + Core info + Selection indicator */}
              <View style={styles.cardTop}>
                <View style={styles.avatarWrap}>
                  <Image
                    source={remoteImageSource(staff.avatar)}
                    style={styles.avatar}
                    accessibilityIgnoresInvertColors
                  />
                  {staff.isOnline && <View style={styles.onlineDot} />}
                </View>

                <View style={styles.cardInfo}>
                  <Text style={styles.staffName} numberOfLines={1}>
                    {staff.fullName}
                  </Text>
                  <View style={styles.ratingRow}>
                    <IconSymbol name="star" size={12} color="#F59E0B" />
                    <Text style={styles.ratingText}>{staff.rating.toFixed(1)}</Text>
                    <Text style={styles.reviewCountText}>({staff.reviewCount})</Text>
                  </View>
                  <Text style={styles.metaText} numberOfLines={1}>
                    {[age ? `${age} tuổi` : '', `${staff.experienceYears} năm KN`]
                      .filter(Boolean)
                      .join(' • ')}
                  </Text>
                </View>

                <View style={[styles.checkCircle, isSelected && styles.checkCircleSelected]}>
                  {isSelected && <IconSymbol name="check" size={12} color="#FFFFFF" />}
                </View>
              </View>

              {/* Middle: Quick highlights */}
              <View style={styles.cardMiddle}>
                {tags.length > 0 ? (
                  <View style={styles.tagRow}>
                    {tags.map((tag, index) => (
                      <View key={index} style={styles.tagPill}>
                        <Text style={styles.tagText} numberOfLines={1}>
                          {tag}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : staff.bio ? (
                  <Text style={styles.bioPreview} numberOfLines={2}>
                    “{staff.bio}”
                  </Text>
                ) : (
                  <Text style={styles.completedText}>
                    {(staff.completedBookingsCount ?? 0) > 0
                      ? `${staff.completedBookingsCount} đơn đã hoàn thành`
                      : 'Sẵn sàng nhận lịch ngay'}
                  </Text>
                )}
              </View>

              {/* Footer: Selection hint + Info button */}
              <View style={styles.cardFooter}>
                <Text style={[styles.selectHint, isSelected && styles.selectHintActive]}>
                  {isSelected ? '✓ Đã chọn' : 'Chạm để chọn'}
                </Text>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Xem thông tin ${staff.fullName}`}
                  disabled={disabled}
                  hitSlop={6}
                  onPress={event => {
                    event.stopPropagation();
                    setInspectedStaff(staff);
                  }}
                  style={styles.infoButton}
                >
                  <IconSymbol name="info" size={13} color="#00875F" />
                  <Text style={styles.infoButtonText}>Xem thông tin</Text>
                </Pressable>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Staff Detail Modal */}
      <Modal
        visible={!!inspectedStaff}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setInspectedStaff(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đóng thông tin nhân viên"
            style={styles.backdropDismiss}
            onPress={() => setInspectedStaff(null)}
          />
          {inspectedStaff && (
            <SafeAreaView style={styles.sheet} edges={['bottom']}>
              <View style={styles.sheetHeader}>
                <Text style={styles.sheetTitle}>Thông tin nhân viên</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Đóng"
                  style={styles.closeBtn}
                  onPress={() => setInspectedStaff(null)}
                >
                  <IconSymbol name="close" size={18} color="#334155" />
                </Pressable>
              </View>

              <ScrollView
                style={styles.sheetScroll}
                contentContainerStyle={styles.sheetBody}
                showsVerticalScrollIndicator={false}
              >
                {/* Profile header */}
                <View style={styles.profileHeader}>
                  <View style={styles.profileAvatarWrap}>
                    <Image
                      source={remoteImageSource(inspectedStaff.avatar)}
                      style={styles.profileAvatar}
                      accessibilityIgnoresInvertColors
                    />
                    {inspectedStaff.isVerified && (
                      <View style={styles.verifiedBadge}>
                        <IconSymbol name="check" size={12} color="#FFFFFF" />
                      </View>
                    )}
                  </View>
                  <View style={styles.profileHeaderInfo}>
                    <Text style={styles.profileName}>{inspectedStaff.fullName}</Text>
                    <Text style={styles.profileSub}>
                      {staffAgeLabel(inspectedStaff)} •{' '}
                      {inspectedStaff.gender === 'FEMALE'
                        ? 'Nữ'
                        : inspectedStaff.gender === 'MALE'
                          ? 'Nam'
                          : 'Khác'}
                    </Text>
                    {inspectedStaff.isVerified && (
                      <View style={styles.verifiedPill}>
                        <IconSymbol name="shield" size={11} color="#047857" />
                        <Text style={styles.verifiedPillText}>Đã xác minh hồ sơ</Text>
                      </View>
                    )}
                  </View>
                </View>

                {/* Metrics */}
                <View style={styles.statsGrid}>
                  <View style={styles.statBox}>
                    <IconSymbol name="star" size={15} color="#F59E0B" />
                    <Text style={styles.statValue}>{inspectedStaff.rating.toFixed(1)}★</Text>
                    <Text style={styles.statLabel}>{inspectedStaff.reviewCount} đánh giá</Text>
                  </View>
                  <View style={styles.statBox}>
                    <IconSymbol name="clock" size={15} color="#00875F" />
                    <Text style={styles.statValue}>{inspectedStaff.experienceYears}</Text>
                    <Text style={styles.statLabel}>Năm KN</Text>
                  </View>
                  <View style={styles.statBox}>
                    <IconSymbol name="award" size={15} color="#00875F" />
                    <Text style={styles.statValue}>{inspectedStaff.completedBookingsCount || 0}</Text>
                    <Text style={styles.statLabel}>Đơn xong</Text>
                  </View>
                </View>

                {/* Operating areas */}
                {inspectedStaff.operatingDistricts.length > 0 && (
                  <View style={styles.detailCard}>
                    <View style={styles.detailCardHeader}>
                      <IconSymbol name="location" size={15} color="#00875F" />
                      <Text style={styles.detailCardTitle}>Khu vực hoạt động</Text>
                    </View>
                    <Text style={styles.detailCardText}>
                      {inspectedStaff.operatingDistricts.join(', ')}
                    </Text>
                  </View>
                )}

                {/* Bio */}
                <View style={styles.detailCard}>
                  <View style={styles.detailCardHeader}>
                    <IconSymbol name="user" size={15} color="#00875F" />
                    <Text style={styles.detailCardTitle}>Giới thiệu</Text>
                  </View>
                  <Text style={styles.detailCardText}>
                    {inspectedStaff.bio || 'Nhân viên chưa cập nhật giới thiệu.'}
                  </Text>
                </View>

                {/* Competencies / Specialties */}
                {(inspectedStaff.competencies.length > 0 || (inspectedStaff.specialties?.length ?? 0) > 0) && (
                  <View style={styles.detailCard}>
                    <View style={styles.detailCardHeader}>
                      <IconSymbol name="sparkle" size={15} color="#00875F" />
                      <Text style={styles.detailCardTitle}>Kỹ năng & Dịch vụ</Text>
                    </View>
                    <View style={styles.skillWrap}>
                      {(inspectedStaff.competencies.length > 0
                        ? inspectedStaff.competencies
                        : inspectedStaff.specialties || []
                      ).map((skill, index) => (
                        <View key={index} style={styles.skillPill}>
                          <IconSymbol name="check" size={11} color="#00875F" />
                          <Text style={styles.skillText}>{skill}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {/* Recent reviews */}
                <View style={styles.detailCard}>
                  <View style={styles.detailCardHeader}>
                    <IconSymbol name="chat" size={15} color="#00875F" />
                    <Text style={styles.detailCardTitle}>Đánh giá gần đây</Text>
                  </View>
                  {reviewsResource.loading ? (
                    <ActivityIndicator size="small" color="#00875F" />
                  ) : reviewsResource.error ? (
                    <Text style={styles.detailMuted}>{reviewsResource.error}</Text>
                  ) : !reviewsResource.data?.length ? (
                    <Text style={styles.detailMuted}>Chưa có nhận xét được công bố.</Text>
                  ) : (
                    reviewsResource.data.slice(0, 3).map(review => (
                      <View key={review.id} style={styles.reviewItem}>
                        <View style={styles.reviewHeader}>
                          <Text style={styles.reviewAuthor}>Khách hàng</Text>
                          <RatingStars rating={review.rating} size={11} />
                        </View>
                        {!!review.comment && (
                          <Text style={styles.reviewComment}>{review.comment}</Text>
                        )}
                        <ReviewPhotoStrip images={review.images} size={56} />
                      </View>
                    ))
                  )}
                </View>
              </ScrollView>

              <View style={styles.sheetFooter}>
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled}
                  style={[
                    styles.selectPrimaryBtn,
                    selectedStaffId === inspectedStaff.id && styles.selectPrimaryBtnActive,
                  ]}
                  onPress={() => {
                    onSelect(inspectedStaff.id);
                    setInspectedStaff(null);
                  }}
                >
                  <Text style={styles.selectPrimaryText}>
                    {selectedStaffId === inspectedStaff.id
                      ? '✓ Đang chọn nhân viên này'
                      : `Chọn ${inspectedStaff.fullName}`}
                  </Text>
                </Pressable>
              </View>
            </SafeAreaView>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  emptyText: {
    fontSize: 12,
    lineHeight: 19,
    color: '#64748B',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  countText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  swipeHint: {
    fontSize: 11,
    fontWeight: '600',
    color: '#00875F',
  },
  carouselContent: {
    gap: CARD_GAP,
    paddingVertical: 2,
    paddingRight: 4,
  },
  staffCard: {
    width: CARD_WIDTH,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#DBE5DF',
    padding: 12,
    justifyContent: 'space-between',
    gap: 10,
  },
  staffCardSelected: {
    borderColor: '#00A675',
    backgroundColor: '#ECFDF5',
  },
  disabledCard: {
    opacity: 0.5,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E2E8F0',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  cardInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  staffName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#163A2C',
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  ratingText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  reviewCountText: {
    fontSize: 11,
    color: '#64748B',
  },
  metaText: {
    fontSize: 11,
    color: '#64748B',
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  checkCircleSelected: {
    borderColor: '#00A675',
    backgroundColor: '#00A675',
  },
  cardMiddle: {
    minHeight: 28,
    justifyContent: 'center',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  tagPill: {
    maxWidth: '100%',
    backgroundColor: '#F1F5F9',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#334155',
  },
  bioPreview: {
    fontSize: 11.5,
    lineHeight: 16,
    color: '#475569',
    fontStyle: 'italic',
  },
  completedText: {
    fontSize: 11.5,
    color: '#475569',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E6EFEA',
  },
  selectHint: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  selectHintActive: {
    color: '#00875F',
    fontWeight: '700',
  },
  infoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    backgroundColor: '#F0FDF8',
  },
  infoButtonText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#00875F',
  },

  /* Modal sheet */
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    maxHeight: '85%',
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#163A2C',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetScroll: {
    flexShrink: 1,
  },
  sheetBody: {
    padding: 16,
    gap: 12,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#DCE8E2',
  },
  profileAvatarWrap: {
    position: 'relative',
  },
  profileAvatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#E2E8F0',
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#00A675',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileHeaderInfo: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '800',
    color: '#163A2C',
  },
  profileSub: {
    fontSize: 13,
    color: '#475569',
  },
  verifiedPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  verifiedPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  statBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: '#DCE8E2',
  },
  statValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#163A2C',
  },
  statLabel: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
  },
  detailCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: '#DCE8E2',
  },
  detailCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  detailCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#163A2C',
  },
  detailCardText: {
    fontSize: 13,
    lineHeight: 20,
    color: '#334155',
  },
  detailMuted: {
    fontSize: 12.5,
    color: '#64748B',
  },
  skillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  skillPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F0FDF8',
    borderWidth: 1,
    borderColor: '#D1FAE5',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  skillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#065F46',
  },
  reviewItem: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 4,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reviewAuthor: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#334155',
  },
  reviewComment: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#475569',
  },
  sheetFooter: {
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  selectPrimaryBtn: {
    backgroundColor: '#00875F',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  selectPrimaryBtnActive: {
    backgroundColor: '#047857',
  },
  selectPrimaryText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
});
