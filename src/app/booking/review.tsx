import * as ImagePicker from 'expo-image-picker';
import { remoteImageSource } from '@/utils/image-source';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandColors, BorderRadius, Spacing } from '@/constants/theme';
import { IconSymbol } from '@/components/common/IconSymbol';
import { CelebrationOverlay } from '@/components/common/CleanMasterAnimations';
import { RatingView } from '@/components/common/RatingView';
import { ReviewPhotoStrip } from '@/components/common/ReviewPhotoStrip';
import { bookingServiceView, ConnectedBooking } from '@/data/connectedBookings';
import { useBookingDetail } from '@/hooks/use-booking-detail';
import { MAX_REVIEW_IMAGES, reviewDraftImage, sendBookingReview, type ReviewDraftImage } from '@/api/bookingReviews';
import type { Staff } from '@/types/user';

const CRITERIA_LIST = [
  'Đúng giờ hẹn',
  'Nhiệt tình chu đáo',
  'Tay nghề chuyên nghiệp',
  'Gọn gàng, sạch sẽ',
  'Lịch sự, trung thực',
  'Bảo quản đồ đạc cẩn thận',
];

export default function ReviewStaffScreen() {
  const router = useRouter(); const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const data = useBookingDetail(bookingId);
  if (!data.booking || data.booking.status !== 'COMPLETED') return <SafeAreaView style={styles.container}><Pressable onPress={() => router.back()}><Text>← Quay lại</Text></Pressable><Text>{data.loading ? 'Đang tải đơn...' : data.error || 'Chỉ đánh giá được đơn đã hoàn tất.'}</Text><Pressable onPress={data.retry}><Text>Thử lại</Text></Pressable></SafeAreaView>;
  return <ReviewContent booking={data.booking} staff={data.staff} />;
}
function ReviewContent({ booking, staff }: { booking: ConnectedBooking; staff?: Staff }) {
  const router = useRouter(); const service = bookingServiceView(booking);
  const [selectedStaffId,setSelectedStaffId]=useState(booking.staffId || booking.assignments.find(a=>a.executionStatus==='COMPLETED')?.staffId || '');
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [rating, setRating] = useState(5);
  const [selectedCriteria, setSelectedCriteria] = useState<string[]>([
    'Đúng giờ hẹn',
    'Tay nghề chuyên nghiệp',
  ]);
  const [comment, setComment] = useState('');
  const [photos, setPhotos] = useState<ReviewDraftImage[]>([]);
  const [picking, setPicking] = useState(false);

  const toggleCriteria = (item: string) => {
    if (selectedCriteria.includes(item)) {
      setSelectedCriteria(selectedCriteria.filter((c) => c !== item));
    } else {
      setSelectedCriteria([...selectedCriteria, item]);
    }
  };

  const pickPhotos = async () => {
    if (saving || picking || photos.length >= MAX_REVIEW_IMAGES) return;
    setPicking(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: MAX_REVIEW_IMAGES - photos.length,
        quality: 1,
      });
      if (result.canceled) return;
      const next = [...photos];
      for (const asset of result.assets) {
        if (next.length >= MAX_REVIEW_IMAGES) break;
        if (!next.some(item => item.asset.uri === asset.uri)) {
          next.push(reviewDraftImage(asset));
        }
      }
      setPhotos(next);
    } catch (error) {
      Alert.alert('Chưa chọn được ảnh', error instanceof Error ? error.message : 'Vui lòng thử lại.');
    } finally {
      setPicking(false);
    }
  };

  const handleSubmit = async () => {
    if (!comment.trim()) {
      Alert.alert('Gợi ý', 'Vui lòng chia sẻ thêm vài dòng cảm nhận để giúp nhân viên hoàn thiện hơn nhé!');
      return;
    }

    if (saving || picking) return;
    setSaving(true);
    try {
      const target = booking.assignments.find(a => a.staffId === selectedStaffId && a.executionStatus === 'COMPLETED');
      if (!target) throw new Error('Chưa có nhân viên hoàn tất trong đơn hàng.');
      await sendBookingReview(booking.id, { staffId: target.staffId, rating, comment: comment.trim(), tags: selectedCriteria }, photos);
      setShowSuccess(true);
    } catch (error) { Alert.alert('Chưa gửi được đánh giá', error instanceof Error ? error.message : 'Vui lòng thử lại.'); }
    finally { setSaving(false); }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()} hitSlop={8}>
          <IconSymbol name="close" size={20} color={BrandColors.gray800} />
        </Pressable>
        <Text style={styles.headerTitle}>Đánh giá dịch vụ</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}>

        {/* Staff & Service Header Card */}
        <View style={styles.staffCard}>
          <Image source={remoteImageSource(staff?.avatar)} style={styles.staffAvatar} />
          <Text style={styles.staffName}>{String(booking.assignments.find(a=>a.staffId===selectedStaffId)?.staffSnapshot?.fullName || staff?.fullName || 'Nhân viên #'+selectedStaffId)}</Text>
          <Text style={styles.serviceName}>
            {service?.name} • Mã đơn: {booking.bookingCode}
          </Text>
        </View>

        {booking.assignments.filter(a=>a.executionStatus==='COMPLETED').length>1 && <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{booking.assignments.filter(a=>a.executionStatus==='COMPLETED').map(a=><Pressable key={a.staffId} onPress={()=>setSelectedStaffId(a.staffId)} style={{padding:10,borderWidth:1,borderRadius:10,borderColor:selectedStaffId===a.staffId?'#059669':'#CBD5E1'}}><Text>{String(a.staffSnapshot?.fullName || 'Nhân viên #'+a.staffId)}</Text></Pressable>)}</View>}
        {/* Interactive Star Rating */}
        <View style={styles.ratingCard}>
          <Text style={styles.ratingTitle}>Bạn hài lòng với chất lượng phục vụ chứ?</Text>
          <RatingView
            rating={rating}
            onRatingChange={setRating}
            interactive
            size={36}
          />
        </View>

        {/* Criteria Tags */}
        <View style={styles.criteriaSection}>
          <Text style={styles.sectionHeading}>Điểm nổi bật của nhân viên:</Text>
          <View style={styles.criteriaGrid}>
            {CRITERIA_LIST.filter((_, index) => index % 2 === 0).map((first, index) => (
              <View key={first} style={styles.criteriaRow}>
                {CRITERIA_LIST.slice(index * 2, index * 2 + 2).map(criterion => {
                  const selected = selectedCriteria.includes(criterion);
                  return (
                    <Pressable key={criterion} accessibilityRole="button" accessibilityState={{ selected }}
                      style={[styles.criteriaChip, selected && styles.criteriaChipSelected]}
                      onPress={() => toggleCriteria(criterion)}>
                      <Text style={[styles.criteriaMark, selected && styles.criteriaTextSelected]}>{selected ? '✓' : '+'}</Text>
                      <Text style={[styles.criteriaText, selected && styles.criteriaTextSelected]}>{criterion}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>

        {/* Detailed Comment Box */}
        <View style={styles.commentSection}>
          <Text style={styles.sectionHeading}>Nhận xét chi tiết</Text>
          <TextInput
            style={styles.commentInput}
            value={comment}
            onChangeText={setComment}
            placeholder="Chia sẻ trải nghiệm của bạn về thái độ phục vụ, thời gian, sự sạch sẽ..."
            multiline
            numberOfLines={4}
          />

          <View style={styles.photoHeader}>
            <Text style={styles.photoLabel}>Ảnh đính kèm (tùy chọn)</Text>
            <Pressable
              accessibilityRole="button"
              disabled={saving || picking || photos.length >= MAX_REVIEW_IMAGES}
              onPress={() => void pickPhotos()}
              style={[styles.addPhotoBtn, (saving || picking || photos.length >= MAX_REVIEW_IMAGES) && { opacity: 0.45 }]}
            >
              <IconSymbol name="image" size={15} color={BrandColors.primaryDark} />
              <Text style={styles.addPhotoText}>
                {picking ? 'Đang chọn…' : `Thêm ảnh (${photos.length}/${MAX_REVIEW_IMAGES})`}
              </Text>
            </Pressable>
          </View>
          <ReviewPhotoStrip
            images={photos.map(item => item.asset.uri)}
            size={68}
            onRemove={index => setPhotos(prev => prev.filter((_, i) => i !== index))}
          />
        </View>

        {/* Submit button */}
        <Pressable style={[styles.submitBtn, (saving || picking) && { opacity: 0.7 }]} disabled={saving || picking} onPress={handleSubmit}>
          {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.submitBtnText}>Gửi đánh giá dịch vụ</Text>}
        </Pressable>

        <View style={{ height: 40 }} />
      </ScrollView>

      <CelebrationOverlay
        visible={showSuccess}
        variant="review"
        title="Cảm ơn đánh giá của bạn!"
        subtitle="Phản hồi của bạn đã được lưu và giúp CleanMaster phục vụ gia đình bạn ngày càng tốt hơn."
        badgeText={`${rating}★ • ${booking.bookingCode}`}
        actionLabel="Hoàn tất"
        onDone={() => {
          setShowSuccess(false);
          router.back();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: BrandColors.gray900,
  },
  scrollContent: {
    padding: Spacing.four,
    gap: 14,
  },
  staffCard: {
    backgroundColor: '#FFF',
    borderRadius: BorderRadius.xl,
    padding: Spacing.four,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  staffAvatar: {
    width: 70,
    height: 70,
    borderRadius: 35,
    marginBottom: 8,
  },
  staffName: {
    fontSize: 16,
    fontWeight: '800',
    color: BrandColors.gray900,
  },
  serviceName: {
    fontSize: 12,
    color: BrandColors.gray500,
    marginTop: 4,
  },
  ratingCard: {
    backgroundColor: '#FFF',
    borderRadius: BorderRadius.xl,
    padding: Spacing.four,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  ratingTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: BrandColors.gray800,
    marginBottom: 6,
    textAlign: 'center',
  },
  criteriaSection: {
    backgroundColor: '#FFF',
    borderRadius: BorderRadius.xl,
    padding: Spacing.four,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: BrandColors.gray900,
    marginBottom: Spacing.two,
  },
  criteriaGrid: {
    gap: 8,
  },
  criteriaRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  criteriaChip: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: BorderRadius.lg,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  criteriaChipSelected: {
    backgroundColor: '#ECFDF5',
    borderColor: BrandColors.primary,
  },
  criteriaText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: BrandColors.gray700,
    fontWeight: '500',
  },
  criteriaMark: {
    width: 13,
    textAlign: 'center',
    fontSize: 13,
    color: BrandColors.gray700,
    fontWeight: '700',
  },
  criteriaTextSelected: {
    color: BrandColors.primary,
    fontWeight: '700',
  },
  commentSection: {
    backgroundColor: '#FFF',
    borderRadius: BorderRadius.xl,
    padding: Spacing.four,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  commentInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: BorderRadius.lg,
    padding: 12,
    fontSize: 13,
    color: BrandColors.gray900,
    height: 100,
    textAlignVertical: 'top',
  },
  photoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  photoLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: BrandColors.gray700,
  },
  addPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.md,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  addPhotoText: {
    fontSize: 12,
    fontWeight: '700',
    color: BrandColors.primaryDark,
  },
  submitBtn: {
    backgroundColor: BrandColors.primary,
    paddingVertical: 14,
    borderRadius: BorderRadius.xl,
    alignItems: 'center',
    elevation: 3,
    shadowColor: BrandColors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
  submitBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
