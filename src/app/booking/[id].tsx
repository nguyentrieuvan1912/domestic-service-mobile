import { BookingComplaintPanel } from '@/components/booking/BookingComplaintPanel';
import { needsStaffResponse } from '@/utils/staff-response';
import { bookingTravelStatus } from '@/utils/booking-travel-status';
import { remoteImageSource } from '@/utils/image-source';
import { BookingChatLink } from '@/components/common/BookingChatLink';
import { BookingCallButton } from '@/components/common/BookingCallButton';
import { canCallBooking } from '@/api/bookingCalls';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  Alert,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandColors, BorderRadius, Spacing } from '@/constants/theme';
import { IconSymbol } from '@/components/common/IconSymbol';
import { BookingStatusBadge } from '@/components/common/BookingStatusBadge';
import { RatingStars } from '@/components/common/RatingStars';
import { PriceSummary } from '@/components/common/PriceSummary';
import { formatVND } from '@/components/common/Badge';
import { CustomerBookings, ConnectedBooking, bookingServiceView } from '@/data/connectedBookings';
import { useBookingDetail, StoredInvoice } from '@/hooks/use-booking-detail';
import type { Staff } from '@/types/user';

export default function BookingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter(); const data = useBookingDetail(id);
  if (!data.booking) return <SafeAreaView style={styles.container}>
    <View style={styles.header}><Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)')}><Text>← Quay lại</Text></Pressable><Text style={styles.headerTitle}>Chi tiết đơn hàng</Text></View>
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 }}>
      {data.loading && <ActivityIndicator color={BrandColors.primary} size="large" />}
      <Text style={{ color: BrandColors.gray700, textAlign: 'center', lineHeight: 22 }}>{data.loading ? 'Đang tải đơn hàng…' : data.error}</Text>
      {!data.loading && <><Text style={{ color: BrandColors.gray500, textAlign: 'center' }}>Ứng dụng sẽ tự kiểm tra lại kết nối.</Text><Pressable accessibilityRole="button" onPress={data.retry} style={{ padding: 14, borderRadius: 12, backgroundColor: BrandColors.primary }}><Text style={{ color: '#fff', fontWeight: '700' }}>Thử kết nối ngay</Text></Pressable></>}
    </View>
  </SafeAreaView>;
  if(needsStaffResponse(data.booking)) return <Redirect href={{pathname:'/booking/waiting',params:{id:data.booking.id}}} />;
  return <BookingDetailContent initial={data.booking} staff={data.staff} invoice={data.invoice} invoiceLoading={data.invoiceLoading} invoiceError={data.invoiceError} refreshError={data.refreshError} retry={data.retry} />;
}
function BookingDetailContent({ initial, staff, invoice, invoiceLoading, invoiceError, refreshError, retry }: { initial: ConnectedBooking; staff?: Staff; invoice?: StoredInvoice; invoiceLoading?: boolean; invoiceError?: string; refreshError?: string; retry: () => void }) {
  const router = useRouter(); const [booking, setBooking] = useState(initial);
  React.useEffect(() => setBooking(initial), [initial]);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const service = bookingServiceView(booking);
  const isCompleted = booking.status === 'COMPLETED';
  const travel = bookingTravelStatus(booking);
  const savedSelections=Object.entries({...booking.service.configuration,...booking.service.answers}).filter(([,value]) => value != null && String(value).trim() !== '');
  const acceptedStaff=booking.assignments.filter(item => ['ACCEPTED','COMPLETED'].includes(item.status));
  const canCancel = ['PENDING', 'AWAITING_PAYMENT', 'MATCHING', 'CONFIRMED', 'ASSIGNED', 'ACCEPTED', 'STAFF_ASSIGNED'].includes(
    booking.status
  );

  const handleCancelBooking = () => {
    Alert.alert(
      'Xác nhận hủy đơn',
      `Bạn có muốn hủy đơn ${booking.bookingCode}? Các đơn khác vẫn giữ nguyên. Yêu cầu sẽ được kiểm tra theo trạng thái thực tế.`,
      [
        { text: 'Giữ lại đơn', style: 'cancel' },
        {
          text: 'Xác nhận hủy',
          style: 'destructive',
          onPress: async () => {
            try { setBooking(await CustomerBookings.cancel(booking.id, 'Khách hàng hủy đơn chủ động')); }
            catch (error) { Alert.alert('Chưa hủy được đơn', error instanceof Error ? error.message : 'Vui lòng thử lại.'); }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {/* Top Header */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)')} hitSlop={8}>
          <IconSymbol name="back" size={20} color={BrandColors.gray800} />
        </Pressable>
        <Text style={styles.headerTitle}>Chi tiết đơn hàng</Text>
        <Pressable
          style={styles.invoiceBtn}
          onPress={() => invoice ? setShowInvoiceModal(true) : invoiceLoading ? Alert.alert('Đang tải hóa đơn', 'Thông tin hóa đơn đang được tải từ hệ thống.') : invoiceError ? Alert.alert('Chưa tải được hóa đơn', invoiceError, [{text:'Đóng'}, {text:'Tải lại', onPress:retry}]) : Alert.alert('Chưa có hóa đơn', 'Hóa đơn được phát hành sau khi có kết quả cuối cùng và quyết toán đơn hàng.')}>
          <Text style={styles.invoiceBtnText}>🧾 Hóa đơn</Text>
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}>
        {!!refreshError && <Pressable onPress={retry} accessibilityRole="button"><Text style={{ color: '#92400E', padding: 12 }}>Đang chờ kết nối để cập nhật đơn. Thông tin bên dưới là lần tải gần nhất. Chạm để thử ngay.</Text></Pressable>}

        {booking.status === 'AWAITING_PAYMENT' && <View style={{ padding: 16, backgroundColor: '#FEF3C7', borderRadius: 14, gap: 8 }}>
          <Text style={{ color: '#92400E', fontWeight: '700' }}>Đơn đang chờ thanh toán</Text>
          <Text style={{ color: '#92400E' }}>Tiếp tục thanh toán để hoàn tất đặt dịch vụ.</Text>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.continuePaymentButton, pressed && styles.continuePaymentPressed]}
            onPress={() => router.push({ pathname: '/booking/payment', params: { id: booking.id } })}>
            <Text style={styles.continuePaymentText}>Tiếp tục thanh toán · {formatVND(booking.totalAmount)}</Text>
            <IconSymbol name="chevronRight" size={16} color="#047857" />
          </Pressable>
        </View>}
        {booking.paymentStatus === 'REFUNDED' && <Text style={{padding:12,color:'#047857'}}>Đã hoàn tiền thanh toán vào ví của bạn.</Text>}
        {/* Status Card & Code */}
        <View style={styles.statusCard}>
          <View style={styles.statusTopRow}>
            <View>
              <Text style={styles.bookingCodeText}>{booking.bookingCode}</Text>
              <Text style={styles.bookingDateText}>
                Đặt ngày: {new Date(booking.createdAt).toLocaleDateString('vi-VN')}
              </Text>
            </View>
            <BookingStatusBadge status={booking.status} />
          </View>

          {booking.status === 'MATCHING' && (
            <View style={styles.matchingNotice}>
              <IconSymbol name="search" size={15} color="#9A3412" />
              <Text style={styles.matchingNoticeText}>
                Đang tìm nhân viên phù hợp gần bạn theo năng lực, khu vực và lịch làm việc...
              </Text>
            </View>
          )}

          {booking.status === 'CANCELLED' && booking.cancellationReason && (
            <View style={styles.cancelNotice}>
              <Text style={styles.cancelNoticeText}>
                Lý do hủy: {booking.cancellationReason}
              </Text>
            </View>
          )}
        </View>

        {/* Service Info Block */}
        <View style={styles.sectionBox}>
          <Text style={styles.sectionHeading}>Dịch vụ đã đặt</Text>
          <View style={styles.serviceRow}>
            <Image source={remoteImageSource(service?.image)} style={styles.serviceThumb} />
            <View style={{ flex: 1 }}>
              <Text style={styles.serviceName}>{service?.name}</Text>
              <Text style={styles.packageLabel}>
                {booking.mode === 'MODE_A' ? 'Tự chọn nhân viên' : 'Khách đăng việc'} • {booking.requiredStaffCount} nhân viên
              </Text>
              <Text style={styles.scheduleText}>
                🕒 {booking.bookingDate} • {booking.startTime} - {booking.endTime}
              </Text>
            </View>
          </View>

          {booking.mode === 'MODE_B' && ['PENDING','MATCHING'].includes(booking.status) && <View style={styles.addonSection}>
            <Text style={styles.subHeading}>Lịch đã lưu — chờ nhân viên phù hợp nhận</Text>
            <Text style={styles.scheduleText}>Đã nhận {acceptedStaff.length}/{booking.requiredStaffCount} nhân viên. Bạn có thể rời màn hình; lịch vẫn được giữ trên hệ thống.</Text>
          </View>}
          {(booking.service.quantity || 1) > 1 && <Text style={styles.scheduleText}>Số lượng gói: {booking.service.quantity}</Text>}
          {/* Add-ons list */}
          {booking.addOns && booking.addOns.length > 0 && (
            <View style={styles.addonSection}>
              <Text style={styles.subHeading}>Dịch vụ bổ sung kèm theo:</Text>
              {booking.addOns.map((add, idx) => (
                <View key={idx} style={styles.addonLine}>
                  <Text style={styles.addonName}>+ {add.addOnName} (x{add.quantity})</Text>
                  <Text style={styles.addonPrice}>{formatVND(add.price * add.quantity)}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {savedSelections.length > 0 && <View style={styles.sectionBox}>
          <Text style={styles.sectionHeading}>Nhu cầu đã lưu cùng lịch</Text>
          {savedSelections.map(([key,value]) => <View key={key} style={{ marginBottom: 12 }}>
            <Text style={styles.subHeading}>{booking.service.answerLabels?.[key] || booking.service.configurationLabels?.[key] || key}</Text>
            <Text style={styles.scheduleText}>{typeof value === 'boolean' ? value ? 'Có' : 'Không' : Array.isArray(value) ? value.join(', ') : String(value)}</Text>
          </View>)}
        </View>}
        {/* Staff Card (If assigned) */}
        {staff && booking.status !== 'MATCHING' && booking.status !== 'NO_STAFF_FOUND' && (
          <View style={styles.sectionBox}>
            <Text style={styles.sectionHeading}>Nhân viên phụ trách</Text>
            <View style={styles.staffRow}>
              <Image source={remoteImageSource(staff.avatar)} style={styles.staffAvatar} />
              <View style={{ flex: 1 }}>
                <Text style={styles.staffName}>{staff.fullName}</Text>
                <RatingStars rating={staff.rating} size={12} reviewCount={staff.reviewCount} />
                <Text style={styles.staffExp}>{staff.experienceYears} năm kinh nghiệm</Text>
              </View>
            </View>

            <View style={styles.staffContactRow}>
              <BookingCallButton bookingId={booking.id} staffId={staff.id}
                disabled={!canCallBooking(booking.status) || !booking.assignments.some(item => item.staffId === staff.id && item.status === 'ACCEPTED')}
                style={[styles.contactBtn, styles.contactBtnCall]} textStyle={styles.contactBtnCallText} />
              <BookingChatLink bookingId={booking.id} staffId={staff?.id}
                style={[styles.contactBtn, styles.contactBtnPrimary]} textStyle={styles.contactBtnTextPrimary} label="💬 Nhắn tin" />
            </View>
          </View>
        )}

        {/* Timeline Progress */}
        <View style={styles.sectionBox}>
          <Text style={styles.sectionHeading}>Tiến trình đơn hàng</Text>
          <View style={styles.timelineList}>
            <View style={styles.timelineStep}>
              <View style={styles.timelineDotActive} />
              <View style={styles.timelineCol}>
                <Text style={styles.timelineStepTitle}>Đã tạo đơn thành công</Text>
                <Text style={styles.timelineStepTime}>Hệ thống ghi nhận đơn và lưu mã đặt lịch</Text>
              </View>
            </View>

            <View style={styles.timelineStep}>
              <View
                style={[
                  styles.timelineDot,
                  ['CONFIRMED', 'STAFF_ASSIGNED', 'IN_PROGRESS', 'COMPLETED'].includes(booking.status) &&
                    styles.timelineDotActive,
                ]}
              />
              <View style={styles.timelineCol}>
                <Text style={styles.timelineStepTitle}>Điều phối & Phân công thợ</Text>
                <Text style={styles.timelineStepTime}>Thợ nhận việc và chuẩn bị di chuyển</Text>
              </View>
            </View>

            <View style={styles.timelineStep} accessibilityLabel={`Thợ đang di chuyển tới. ${travel.description}`}>
              <View style={[styles.timelineDot, travel.active && styles.timelineDotActive]} />
              <View style={styles.timelineCol}>
                <Text style={styles.timelineStepTitle}>Thợ đang di chuyển tới</Text>
                <Text style={styles.timelineStepTime}>{travel.description}</Text>
              </View>
            </View>

            <View style={styles.timelineStep}>
              <View
                style={[
                  styles.timelineDot,
                  ['IN_PROGRESS', 'COMPLETED'].includes(booking.status) && styles.timelineDotActive,
                ]}
              />
              <View style={styles.timelineCol}>
                <Text style={styles.timelineStepTitle}>Thực hiện dịch vụ</Text>
                <Text style={styles.timelineStepTime}>Nhân viên làm việc theo quy trình 5 sao</Text>
              </View>
            </View>

            <View style={styles.timelineStep}>
              <View
                style={[
                  styles.timelineDot,
                  booking.status === 'COMPLETED' && styles.timelineDotActive,
                ]}
              />
              <View style={styles.timelineCol}>
                <Text style={styles.timelineStepTitle}>Nghiệm thu & Hoàn tất</Text>
                <Text style={styles.timelineStepTime}>Bàn giao sạch sẽ, thanh toán và đánh giá</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Price & Payment Summary */}
        <PriceSummary
          packagePrice={booking.packagePrice}
          addOns={booking.addOns?.map((a) => ({
            name: a.addOnName,
            price: a.price,
            quantity: a.quantity,
          }))}
          staffCount={booking.requiredStaffCount}
          discountAmount={booking.discountAmount}
          voucherCode={booking.promotionCode}
          totalAmount={booking.totalAmount}
        />

        {/* Action Buttons */}
        <BookingComplaintPanel key={booking.id} booking={booking} />
        <View style={styles.bottomActions}>
          {isCompleted && (
            <Pressable
              style={styles.rateBtn}
              onPress={() =>
                router.push({
                  pathname: '/booking/review',
                  params: { bookingId: booking.id },
                })
              }>
              <Text style={styles.rateBtnText}>Đánh giá nhân viên</Text>
            </Pressable>
          )}

          {canCancel && (
            <Pressable style={styles.cancelBtn} onPress={handleCancelBooking}>
              <Text style={styles.cancelBtnText}>Hủy đơn dịch vụ</Text>
            </Pressable>
          )}

          <Pressable
            style={styles.rebookBtn}
            onPress={() =>
              router.push({
                pathname: '/booking/rebook',
                params: { sourceId: booking.id },
              })
            }>
            <Text style={styles.rebookBtnText}>
              {booking.staffId && staff ? `Đặt lại với ${staff.fullName}` : 'Đặt lại dịch vụ này'}
            </Text>
          </Pressable>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* VAT / PAYMENT INVOICE MODAL */}
      <Modal
        visible={showInvoiceModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowInvoiceModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.invoiceModalBox}>
            <View style={styles.invoiceModalHeader}>
              <Text style={styles.invoiceModalTitle}>Hóa đơn dịch vụ điện tử</Text>
              <Pressable onPress={() => setShowInvoiceModal(false)}>
                <IconSymbol name="close" size={20} color={BrandColors.gray800} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 400 }}>
              <Text style={styles.invCode}>Số hóa đơn: {invoice?.invoiceNumber || ''}</Text>
              <Text style={styles.invDate}>Ngày lập: {invoice?.issuedAt ? new Date(invoice.issuedAt).toLocaleDateString('vi-VN') : ''}</Text>

              <View style={styles.invDivider} />

              <Text style={styles.invCompany}>ĐƠN VỊ CUNG CẤP: HOMECARE PLATFORM</Text>
              <Text style={styles.invSub}>Chứng từ quyết toán dịch vụ</Text>
              <Text style={styles.invSub}>Dịch vụ: {service?.name}</Text>

              <View style={styles.invDivider} />

              <View style={styles.invRow}>
                <Text style={styles.invItem}>Giá dịch vụ</Text>
                <Text style={styles.invVal}>{formatVND(booking.packagePrice)}</Text>
              </View>
              {booking.addOnsTotal > 0 && (
                <View style={styles.invRow}>
                  <Text style={styles.invItem}>Dịch vụ thêm</Text>
                  <Text style={styles.invVal}>{formatVND(booking.addOnsTotal)}</Text>
                </View>
              )}
              {booking.discountAmount > 0 && (
                <View style={styles.invRow}>
                  <Text style={[styles.invItem, { color: '#059669' }]}>Chiết khấu khuyến mãi</Text>
                  <Text style={[styles.invVal, { color: '#059669' }]}>-{formatVND(booking.discountAmount)}</Text>
                </View>
              )}

              <View style={styles.invDivider} />

              <View style={styles.invRow}>
                <Text style={styles.invTotalLabel}>Tổng thanh toán:</Text>
                <Text style={styles.invTotalVal}>{formatVND(booking.totalAmount)}</Text>
              </View>
              <Text style={styles.invPaidStatus}>Trạng thái: {invoice?.status}</Text>
            </ScrollView>

            <Pressable
              style={styles.closeInvoiceBtn}
              onPress={() => setShowInvoiceModal(false)}>
              <Text style={styles.closeInvoiceText}>Đóng hóa đơn</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
    paddingVertical: 10,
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
  invoiceBtn: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.md,
  },
  invoiceBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: BrandColors.primary,
  },
  scrollContent: {
    padding: Spacing.three,
    gap: 12,
  },
  continuePaymentButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 46,
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#047857',
    borderRadius: 10,
  },
  continuePaymentPressed: { backgroundColor: '#D1FAE5' },
  continuePaymentText: { flexShrink: 1, color: '#047857', fontWeight: '700' },
  statusCard: {
    backgroundColor: '#FFF',
    borderRadius: BorderRadius.xl,
    padding: Spacing.three,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statusTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bookingCodeText: {
    fontSize: 16,
    fontWeight: '800',
    color: BrandColors.gray900,
  },
  bookingDateText: {
    fontSize: 11,
    color: BrandColors.gray400,
    marginTop: 2,
  },
  matchingNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: '#FFEDD5',
    padding: 10,
    borderRadius: BorderRadius.md,
    marginTop: 10,
  },
  matchingNoticeText: {
    flex: 1,
    fontSize: 12,
    color: '#9A3412',
    fontWeight: '600',
  },
  cancelNotice: {
    backgroundColor: '#FEE2E2',
    padding: 10,
    borderRadius: BorderRadius.md,
    marginTop: 10,
  },
  cancelNoticeText: {
    fontSize: 12,
    color: BrandColors.danger,
    fontWeight: '600',
  },
  sectionBox: {
    backgroundColor: '#FFF',
    borderRadius: BorderRadius.xl,
    padding: Spacing.three,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: BrandColors.gray900,
    marginBottom: Spacing.two,
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  serviceThumb: {
    width: 64,
    height: 64,
    borderRadius: BorderRadius.md,
  },
  serviceName: {
    fontSize: 14,
    fontWeight: '700',
    color: BrandColors.gray900,
  },
  packageLabel: {
    fontSize: 12,
    color: BrandColors.gray500,
    marginVertical: 2,
  },
  scheduleText: {
    fontSize: 12,
    color: BrandColors.primary,
    fontWeight: '600',
  },
  addonSection: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  subHeading: {
    fontSize: 12,
    fontWeight: '600',
    color: BrandColors.gray700,
    marginBottom: 4,
  },
  addonLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  addonName: {
    fontSize: 12,
    color: BrandColors.gray600,
  },
  addonPrice: {
    fontSize: 12,
    fontWeight: '600',
    color: BrandColors.gray800,
  },
  staffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  staffAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  staffName: {
    fontSize: 14,
    fontWeight: '700',
    color: BrandColors.gray900,
    marginBottom: 2,
  },
  staffExp: {
    fontSize: 11,
    color: BrandColors.gray500,
    marginTop: 2,
  },
  staffContactRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  contactBtn: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    paddingVertical: 8,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
  },
  contactBtnCall: {
    backgroundColor: BrandColors.primaryDark,
    borderColor: BrandColors.primaryDark,
  },
  contactBtnCallText: {
    fontSize: 12,
    fontWeight: '700',
    color: BrandColors.white,
  },
  contactBtnPrimary: {
    backgroundColor: '#ECFDF5',
  },
  contactBtnTextPrimary: {
    fontSize: 12,
    fontWeight: '700',
    color: BrandColors.primary,
  },
  timelineList: {
    gap: 12,
  },
  timelineStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#CBD5E1',
    marginTop: 4,
  },
  timelineDotActive: {
    backgroundColor: BrandColors.primary,
  },
  timelineCol: {
    flex: 1,
  },
  timelineStepTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: BrandColors.gray800,
  },
  timelineStepTime: {
    fontSize: 11,
    color: BrandColors.gray400,
    marginTop: 2,
  },
  bottomActions: {
    gap: 10,
    marginTop: 6,
  },
  rateBtn: {
    backgroundColor: '#FEF3C7',
    paddingVertical: 12,
    borderRadius: BorderRadius.xl,
    alignItems: 'center',
  },
  rateBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#D97706',
  },
  cancelBtn: {
    backgroundColor: '#FEE2E2',
    paddingVertical: 12,
    borderRadius: BorderRadius.xl,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: BrandColors.danger,
  },
  rebookBtn: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingVertical: 12,
    borderRadius: BorderRadius.xl,
    alignItems: 'center',
  },
  rebookBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: BrandColors.gray700,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  invoiceModalBox: {
    backgroundColor: '#FFF',
    borderRadius: BorderRadius.xl,
    padding: Spacing.four,
  },
  invoiceModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.three,
  },
  invoiceModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: BrandColors.gray900,
  },
  invCode: {
    fontSize: 12,
    fontWeight: '700',
    color: BrandColors.gray800,
  },
  invDate: {
    fontSize: 11,
    color: BrandColors.gray500,
    marginTop: 2,
  },
  invDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 10,
  },
  invCompany: {
    fontSize: 12,
    fontWeight: '700',
    color: BrandColors.gray900,
  },
  invSub: {
    fontSize: 11,
    color: BrandColors.gray600,
    marginTop: 2,
  },
  invRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  invItem: {
    fontSize: 12,
    color: BrandColors.gray700,
  },
  invVal: {
    fontSize: 12,
    fontWeight: '600',
    color: BrandColors.gray900,
  },
  invTotalLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: BrandColors.gray900,
  },
  invTotalVal: {
    fontSize: 16,
    fontWeight: '800',
    color: BrandColors.primary,
  },
  invPaidStatus: {
    fontSize: 11,
    color: '#059669',
    fontWeight: '600',
    marginTop: 6,
  },
  closeInvoiceBtn: {
    backgroundColor: BrandColors.primary,
    paddingVertical: 12,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    marginTop: Spacing.four,
  },
  closeInvoiceText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
