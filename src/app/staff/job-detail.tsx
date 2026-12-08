import { JobEvidencePanel } from '@/components/staff/JobEvidencePanel';
import { StaffBookingCancellation } from '@/components/staff/StaffBookingCancellation';
import { remoteImageSource } from '@/utils/image-source';
import React, { useState, useEffect, useRef } from 'react';
import {
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandColors, BorderRadius, Spacing } from '@/constants/theme';
import { IconSymbol } from '@/components/common/IconSymbol';
import { StaffService, JobStepStatus, JobDetailResult, OpenOpportunity } from '@/data/staffService';
import { BookingChatLink } from '@/components/common/BookingChatLink';
import { BookingCallButton } from '@/components/common/BookingCallButton';
import { canCallBooking } from '@/api/bookingCalls';
import { useAuth } from '@/context/AuthContext';
import { useStaffMatching } from '@/hooks/use-staff-matching';
import { getCapabilityActor } from '@/data/staffCapabilityAdapter';
import { StaffMatchingRepository } from '@/data/connectedStaffRepository';
import { opportunityTime } from '@/components/staff/StaffMatchingList';
import { operationRequest } from '@/api/operations';
import { EmptyState } from '@/components/common/EmptyState';
import { CelebrationOverlay } from '@/components/common/CleanMasterAnimations';

export default function StaffJobDetailScreen() {
  const { currentUser, currentStaff } = useAuth();
  const router = useRouter();
  if (!getCapabilityActor(currentUser, currentStaff)) return <SafeAreaView style={styles.centerContainer}><EmptyState icon="shield" title="Vui lòng đăng nhập nhân viên" actionText="Đăng nhập" onAction={() => router.replace('/auth/login')} /><Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/auth/login')}><Text>Quay lại</Text></Pressable></SafeAreaView>;
  return <StaffJobDetailContent key={currentUser!.id} />;
}
function StaffJobDetailContent() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { currentStaff } = useAuth();
  const staffId = currentStaff?.id || '';
  const matching = useStaffMatching();
  const [openDetails, setOpenDetails] = useState<Partial<OpenOpportunity>>();
  const [detailError, setDetailError] = useState('');
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [claimBusy, setClaimBusy] = useState(false);
  const [showCancellation, setShowCancellation] = useState(false);
  const [evidenceReady, setEvidenceReady] = useState(false);
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [completedCelebration, setCompletedCelebration] = useState(false);
  useEffect(() => setEvidenceReady(false), [id]);
  const claiming = useRef(false);

  const [detailResult, setDetailResult] = useState<JobDetailResult>(() =>
    id ? StaffService.getJobDetail(staffId, id) : { kind: 'NOT_FOUND', reason: 'Không tìm thấy ca làm việc.' }
  );

  useEffect(() => {
    const update = () => {
      if (id) {
        setDetailResult(StaffService.getJobDetail(staffId, id));
      }
    };
    update();
    const unsubscribe = StaffService.subscribe(update);
    return unsubscribe;
  }, [id, staffId]);
  useEffect(() => {
    if (detailResult.kind !== 'OPEN_OPPORTUNITY') return;
    const controller = new AbortController();
    setOpenDetails(undefined); setDetailError('');
    void operationRequest<Partial<OpenOpportunity>>('booking', '/staff/opportunities/' + id, 'GET', undefined, controller.signal)
      .then(value => { if (!controller.signal.aborted) setOpenDetails({ ...value, id: String(value.id) }); })
      .catch(error => { if (!controller.signal.aborted) setDetailError(error instanceof Error ? error.message : 'Chưa tải được thông tin đơn.'); });
    return () => controller.abort();
  }, [id, staffId, detailResult.kind, detailAttempt]);

  const claim = async () => {
    if (claiming.current) return;
    claiming.current = true; setClaimBusy(true); setDetailError('');
    try {
      const result = await StaffService.claimOpenShift(id, staffId);
      if (result.success) setDetailResult({ kind: 'ASSIGNMENT', assignment: result.assignment });
      else { setDetailError(result.reason); matching.retry(); }
    } finally { claiming.current = false; setClaimBusy(false); }
  };

  // Access Denied Screen (Security Guard against cross-staff access)
  if (detailResult.kind === 'FORBIDDEN') {
    return (
      <SafeAreaView style={styles.centerContainer} edges={['top', 'bottom']}>
        <View style={styles.forbiddenIconWrap}>
          <IconSymbol name="shield" size={48} color="#DC2626" />
        </View>
        <Text style={styles.forbiddenTitle}>Không có quyền truy cập</Text>
        <Text style={styles.forbiddenText}>
          {detailResult.reason || 'Ca làm việc này đã được nhận bởi nhân viên khác. Bạn không thể xem hoặc chỉnh sửa thông tin này.'}
        </Text>
        <Pressable
          style={styles.primaryActionButton}
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/staff/jobs');
            }
          }}
        >
          <Text style={styles.primaryActionText}>Quay lại danh sách</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  // Not Found Screen
  if (detailResult.kind === 'NOT_FOUND') {
    return (
      <SafeAreaView style={styles.centerContainer} edges={['top', 'bottom']}>
        <Text style={styles.notFoundText}>{detailResult.reason || 'Không tìm thấy thông tin ca làm việc.'}</Text>
        <Pressable
          style={styles.backBtn}
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/staff/jobs');
            }
          }}
        >
          <Text style={styles.backBtnText}>Quay lại</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const isAssignment = detailResult.kind === 'ASSIGNMENT';
  const assignment = isAssignment ? detailResult.assignment : undefined;
  const opportunity = !isAssignment ? { ...detailResult.opportunity, ...(openDetails?.id === id ? openDetails : {}) } : undefined;
  const commonItem = (assignment || opportunity)!;
  const matchItem = opportunity && matching.actor && matching.data ? StaffMatchingRepository.detail(matching.actor, opportunity.id) : undefined;
  const eligibility = { allowed: matching.status === 'READY' && !!matchItem?.eligibility.allowed, reason: matching.status === 'LOADING' ? 'Đang kiểm tra điều kiện…' : matching.status === 'ERROR' ? matching.error : matchItem?.eligibility.reasons.map(item => item.message).join('\n') };

  // Workflow steps for Accepted Assignments only
  const steps: { key: JobStepStatus; title: string; desc: string }[] = [
    { key: 'ACCEPTED', title: 'Đã nhận ca', desc: 'Đã xác nhận ca làm' },
    { key: 'EN_ROUTE', title: 'Đang di chuyển', desc: 'Đang trên đường đến' },
    { key: 'IN_PROGRESS', title: 'Đang làm việc', desc: 'Bắt đầu tính giờ làm' },
    { key: 'COMPLETED', title: 'Hoàn thành', desc: 'Nghiệm thu & nhận tiền' },
  ];

  const getStepIndex = (status?: JobStepStatus) => {
    switch (status) {
      case 'ACCEPTED':
        return 0;
      case 'EN_ROUTE':
        return 1;
      case 'IN_PROGRESS':
        return 2;
      case 'COMPLETED':
        return 3;
      default:
        return 0;
    }
  };

  const currentStepIdx = isAssignment ? getStepIndex(assignment?.status) : 0;

  const handleNextStep = () => {
    if (!assignment) return;

    if (assignment.status === 'ACCEPTED') {
      Alert.alert(
        'Bắt đầu di chuyển',
        `Xác nhận bạn đang di chuyển đến địa chỉ của khách hàng ${assignment.customerName}?`,
        [
          { text: 'Chưa' },
          {
            text: 'Xác nhận bắt đầu',
            onPress: async () => {
              const res = await StaffService.updateJobStatus(assignment.id, 'EN_ROUTE', staffId);
              if (!res.success && res.reason) {
                Alert.alert('Lỗi', res.reason);
              }
            },
          },
        ]
      );
    } else if (assignment.status === 'EN_ROUTE') {
      Alert.alert(
        'Đã đến nơi',
        'Hãy lưu ảnh hoặc video hiện trạng trước và sau khi làm. Mỗi mục cần ít nhất một tệp để nghiệm thu. Tệp tải lên được lưu vào đơn và gửi vào chat với khách hàng.',
        [
          { text: 'Chưa' },
          {
            text: 'Bắt đầu làm việc ngay',
            onPress: async () => {
              const res = await StaffService.updateJobStatus(assignment.id, 'IN_PROGRESS', staffId);
              if (!res.success && res.reason) {
                Alert.alert('Lỗi', res.reason);
              }
            },
          },
        ]
      );
    } else if (assignment.status === 'IN_PROGRESS') {
      if (evidenceBusy) return;
      if (!evidenceReady) { Alert.alert('Chưa đủ minh chứng', 'Hãy tải ít nhất một ảnh hoặc video trong mỗi mục Trước và Sau.'); return; }
      Alert.alert(
        assignment.paymentMethod === 'CASH' ? 'Bạn đã thu tiền khách chưa?' : 'Nghiệm thu & Hoàn thành',
        assignment.paymentMethod === 'CASH' ? `Xác nhận đã thu đủ ${new Intl.NumberFormat('vi-VN').format(assignment.cashCollectionAmount ?? assignment.totalCustomerPaid)}đ cho phần việc của bạn. Khi đơn hoàn tất đủ minh chứng trước và sau, hệ thống tự cộng lại 80% phần tiền này vào ví nhân viên.` : 'Xác nhận các hạng mục đã hoàn thành và đã gửi đủ minh chứng trước và sau? Hệ thống tự chia 80% tiền dịch vụ cho ví nhân viên khi tất cả nhân viên hoàn thành.',
        [
          { text: assignment.paymentMethod === 'CASH' ? 'Chưa thu tiền' : 'Kiểm tra lại', style: 'cancel' },
          {
            text: assignment.paymentMethod === 'CASH' ? 'Đã thu tiền · Hoàn thành' : 'Hoàn thành ca làm',
            onPress: async () => {
              const res = await StaffService.updateJobStatus(assignment.id, 'COMPLETED', staffId, assignment.paymentMethod === 'CASH');
              if (res.success) {
                setCompletedCelebration(true);
              } else if (res.reason) {
                Alert.alert('Không thể hoàn thành', res.reason);
              }
            },
          },
        ]
      );
    }
  };

  const handleToggleChecklist = async (checkId: string) => {
    if (!assignment) return;
    const res = await StaffService.toggleChecklistItem(assignment.id, checkId, staffId);
    if (res.assignment) {
      setDetailResult({ kind: 'ASSIGNMENT', assignment: res.assignment });
    }
  };

  const handleOpenMap = () => {
    if (!commonItem.address) return;
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(commonItem.address)}`)
      .catch(() => Alert.alert('Chưa mở được Google Maps', 'Thiết bị chưa mở được ứng dụng bản đồ.'));
  };

  const handleReportIssue = () => {
    Alert.alert(
      'Báo cáo sự cố ca làm',
      'Vui lòng chọn loại sự cố bạn gặp phải:',
      [
        { text: 'Khách không có nhà / không liên lạc được', onPress: async () => { try { await StaffService.reportIssue(staffId, commonItem.id, 'Khách không có nhà / không liên lạc được'); Alert.alert('Đã gửi', 'Sự cố đã được lưu để Admin xử lý.'); } catch (error) { Alert.alert('Chưa gửi được', error instanceof Error ? error.message : 'Vui lòng thử lại.'); } } },
        { text: 'Khối lượng công việc phát sinh quá nhiều', onPress: async () => { try { await StaffService.reportIssue(staffId, commonItem.id, 'Khối lượng công việc phát sinh quá nhiều'); Alert.alert('Đã gửi', 'Sự cố đã được lưu để Admin xử lý.'); } catch (error) { Alert.alert('Chưa gửi được', error instanceof Error ? error.message : 'Vui lòng thử lại.'); } } },
        { text: 'Khác (Liên hệ tổng đài 1900 6868)' },
        { text: 'Đóng', style: 'cancel' },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {/* Top Navigation */}
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Quay lại danh sách ca" style={styles.iconCircle} onPress={() => router.canGoBack() ? router.back() : router.replace('/staff/jobs')}>
          <IconSymbol name="back" size={22} color={BrandColors.gray800} />
        </Pressable>
        <View style={styles.topBarCenter}>
          <Text style={styles.topBarTitle}>
            {isAssignment ? 'Chi tiết ca làm việc' : 'Thông tin ca mở nhận ngay'}
          </Text>
          <Text style={styles.topBarSubtitle}>
            {commonItem.bookingCode} {isAssignment ? '' : '• Chưa nhận'}
          </Text>
        </View>
        <Pressable style={styles.iconCircle} onPress={handleReportIssue}>
          <IconSymbol name="warning" size={18} color="#D97706" />
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* Banner for Open Opportunity */}
        {!isAssignment && (
          <View style={styles.openNoticeBanner}>
            <View style={styles.openNoticeHeader}>
              <IconSymbol name="sparkles" size={20} color="#047857" />
              <Text style={styles.openNoticeTitle}>Điều kiện nhận ca</Text>
            </View>
            <Text style={styles.openNoticeDesc}>Kiểm tra địa chỉ, thời gian và công việc khách đã chọn trước khi nhận ca.</Text>
            {!eligibility.allowed && <Text style={styles.openNoticeDesc}>{eligibility.reason}</Text>}
            <Pressable style={[styles.primaryActionButton, !eligibility.allowed && { backgroundColor: BrandColors.gray400 }]}
              disabled={!eligibility.allowed || claimBusy || openDetails?.id !== id} accessibilityRole="button" accessibilityState={{ disabled: !eligibility.allowed || claimBusy || openDetails?.id !== id }}
              accessibilityLabel="Nhận ca làm việc này" onPress={() => void claim()}>
              <Text style={styles.primaryActionText}>
                {claimBusy ? 'Đang xác nhận nhận ca…' : matching.status === 'LOADING' ? 'Đang kiểm tra điều kiện…' : eligibility.allowed ? openDetails?.id !== id ? 'Đang tải thông tin đơn…' : 'Nhận ca làm việc này' : 'Chưa đủ điều kiện nhận ca'}
              </Text>
            </Pressable>
            {!!detailError && <Text accessibilityRole="alert" style={{ color: '#B91C1C' }}>{detailError}</Text>}
            {(!!detailError || matching.status === 'ERROR') && <Pressable accessibilityRole="button" onPress={() => { setDetailAttempt(value => value + 1); matching.retry(); }}><Text style={{ color: BrandColors.primaryDark }}>Tải lại thông tin ca</Text></Pressable>}
          </View>
        )}

        {(opportunity?.mode === 'A' || assignment?.canCancelSelectedBooking) && (
          <Pressable accessibilityRole="button" disabled={claimBusy} onPress={() => setShowCancellation(true)}
            style={{ borderWidth: 1, borderColor: '#FECACA', borderRadius: BorderRadius.md, padding: Spacing.three }}>
            <Text style={{ color: '#B91C1C', fontWeight: '700', textAlign: 'center' }}>Hủy đơn</Text>
          </Pressable>
        )}
        {showCancellation && <StaffBookingCancellation key={id} bookingId={id} staffId={staffId} onClose={() => setShowCancellation(false)} />}
        {assignment?.status === 'CANCELLED' && <View style={styles.stepperCard}>
          <Text style={[styles.stepperHeader, { color: '#B91C1C' }]}>Đã hủy lời mời / ca làm việc</Text>
          <Text style={{ color: '#475569', lineHeight: 22 }}>{assignment.cancellationReason || 'Ca làm việc đã được hủy.'}</Text>
          {assignment.responseTimedOut && <Text style={{ color: '#92400E', lineHeight: 22, marginTop: 8 }}>Hết thời gian nhận đơn. Hãy chú ý lời mời và phản hồi sớm hơn để có doanh thu tốt hơn.</Text>}
        </View>}
        {/* Stepper Card only for Accepted Assignments */}
        {isAssignment && assignment && assignment.status !== 'CANCELLED' && (
          <>
            <View style={styles.stepperCard}>
              <Text style={styles.stepperHeader}>Tiến trình làm việc</Text>
              <View style={styles.stepperRow}>
                {steps.map((s, idx) => {
                  const isPastOrCurrent = idx <= currentStepIdx;
                  const isCurrent = idx === currentStepIdx;
                  return (
                    <React.Fragment key={s.key}>
                      <View style={styles.stepNodeWrap}>
                        <View
                          style={[
                            styles.stepNode,
                            isPastOrCurrent && styles.stepNodeDone,
                            isCurrent && styles.stepNodeActive,
                          ]}
                        >
                          {idx < currentStepIdx || assignment.status === 'COMPLETED' ? (
                            <Text style={styles.stepNodeCheck}>✓</Text>
                          ) : (
                            <Text
                              style={[
                                styles.stepNodeNum,
                                isPastOrCurrent && styles.stepNodeNumActive,
                              ]}
                            >
                              {idx + 1}
                            </Text>
                          )}
                        </View>
                        <Text
                          style={[
                            styles.stepNodeTitle,
                            isPastOrCurrent && styles.stepNodeTitleActive,
                          ]}
                          numberOfLines={1}
                        >
                          {s.title}
                        </Text>
                      </View>
                      {idx < steps.length - 1 && (
                        <View
                          style={[
                            styles.stepLine,
                            idx < currentStepIdx && styles.stepLineDone,
                          ]}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </View>

              {/* Current Step Instruction Banner */}
              <View style={styles.stepInstruction}>
                <Text style={styles.instructionTitle}>
                  {assignment.status === 'ACCEPTED'
                    ? 'Ca đã được nhận thành công'
                    : assignment.status === 'EN_ROUTE'
                    ? 'Đang trên đường đến nhà khách'
                    : assignment.status === 'IN_PROGRESS'
                    ? 'Đang tiến hành công việc'
                    : 'Ca làm việc đã hoàn thành xuất sắc'}
                </Text>
                <Text style={styles.instructionDesc}>
                  {assignment.status === 'ACCEPTED'
                    ? 'Vui lòng chuẩn bị trang phục, dụng cụ và bấm bắt đầu di chuyển trước giờ hẹn 15-30 phút.'
                    : assignment.status === 'EN_ROUTE'
                    ? 'Hãy chú ý an toàn giao thông. Khi đến nơi, bấm "Đã đến nơi" để xác nhận gặp gia chủ.'
                    : assignment.status === 'IN_PROGRESS'
                    ? 'Tải ảnh và video ngay trong từng mục minh chứng. Có thể xóa tệp trước khi xác nhận nghiệm thu.'
                    : 'Trạng thái hoàn thành đã được lưu. Thu nhập được ghi nhận sau khi quyết toán đơn.'}
                </Text>
              </View>
            </View>

            {['EN_ROUTE','IN_PROGRESS','COMPLETED'].includes(assignment.status) && <JobEvidencePanel key={assignment.id} bookingId={assignment.id} status={assignment.status} onReadyChange={setEvidenceReady} onBusyChange={setEvidenceBusy} />}

            {/* Action Button for Current Step */}
            {assignment.status !== 'COMPLETED' ? (
              <Pressable style={[styles.primaryActionButton, evidenceBusy && { opacity: 0.55 }]} disabled={evidenceBusy} onPress={handleNextStep}>
                <Text style={styles.primaryActionText}>
                  {assignment.status === 'ACCEPTED'
                    ? 'Bắt đầu di chuyển đến nhà khách 🚀'
                    : assignment.status === 'EN_ROUTE'
                    ? 'Đã đến nơi & Gặp gia chủ 📍'
                    : 'Nghiệm thu & Hoàn thành ca làm ✨'}
                </Text>
              </Pressable>
            ) : (
              <View style={styles.completedNotice}>
                <Text style={styles.completedNoticeText}>
                  ✅ Ca làm việc đã hoàn thành • Thu nhập theo kết quả quyết toán
                </Text>
              </View>
            )}
          </>
        )}

        {/* Contact is available only after ownership of an assignment. */}
        {assignment && <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>Khách hàng liên hệ</Text>
          <View style={styles.customerRow}>
            {commonItem.customerAvatar ? <Image source={remoteImageSource(commonItem.customerAvatar)} style={styles.customerAvatar} /> : <View style={[styles.customerAvatar, { alignItems: 'center', justifyContent: 'center', backgroundColor: BrandColors.gray100 }]}><IconSymbol name="user" size={24} color={BrandColors.gray500} /></View>}
            <View style={styles.customerInfo}>
              <Text style={styles.customerName}>{commonItem.customerName}</Text>
              <Text style={styles.customerPhone}>{commonItem.customerPhone ? `📞 ${commonItem.customerPhone}` : 'Chưa có số điện thoại liên hệ'}</Text>

            </View>
            <View style={styles.contactButtons}>
              <BookingCallButton bookingId={assignment.id} staffId={staffId}
                disabled={!canCallBooking(assignment.bookingStatus) || !['ACCEPTED', 'EN_ROUTE', 'IN_PROGRESS'].includes(assignment.status)}
                style={styles.contactBtnCall} textStyle={styles.contactBtnCallText} />
              <BookingChatLink bookingId={assignment.id} staffId={staffId}
                style={styles.contactBtnChat} textStyle={styles.contactBtnChatText} />
            </View>
          </View>
        </View>}

        {/* Location & Time */}
        <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>Thời gian & Địa điểm</Text>
          <View style={styles.infoRow}>
            <IconSymbol name="⏱️" style={styles.infoIcon} />
            <View style={styles.infoContent}>
              <Text style={styles.infoLabel}>Khung giờ làm việc</Text>
              <Text style={styles.infoValue}>
                {commonItem.startsAt && commonItem.endsAt ? opportunityTime({ startsAt: commonItem.startsAt, endsAt: commonItem.endsAt }) : `${commonItem.date} • ${commonItem.timeSlot}`}
              </Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <IconSymbol name="📍" style={styles.infoIcon} />
            <View style={styles.infoContent}>
              <Text style={styles.infoLabel}>Địa chỉ khách đã đặt</Text>
              <Text style={styles.infoValue}>{commonItem.address || (detailError ? 'Chưa tải được địa chỉ cụ thể' : 'Đang tải địa chỉ…')}</Text>
              <Text style={styles.infoSubValue}>Khu vực: {[commonItem.district, commonItem.city].filter(Boolean).join(', ')}</Text>
            </View>
          </View>

          {!!commonItem.address && <Pressable accessibilityRole="button" style={styles.mapButton} onPress={handleOpenMap}>
            <IconSymbol name="location" size={16} color="#2563EB" />
            <Text style={styles.mapButtonText}>Mở địa chỉ trên Google Maps</Text>
          </Pressable>}
        </View>

        {/* Service Details & Notes */}
        <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>Chi tiết dịch vụ</Text>
          <View style={styles.serviceDetailHeader}>
            <View style={styles.serviceIconSmall}>
              <IconSymbol name={commonItem.serviceIcon || 'clean'} size={18} color="#047857" />
            </View>
            <View>
              <Text style={styles.serviceTitleBig}>{commonItem.serviceName}</Text>
              <Text style={styles.packageSubtitle}>{commonItem.packageTitle}</Text>
            </View>
          </View>

          {commonItem.addOnsText ? (
            <View style={styles.addOnBox}>
              <Text style={styles.addOnLabel}>Dịch vụ phụ trợ kèm theo:</Text>
              <Text style={styles.addOnValue}>+ {commonItem.addOnsText}</Text>
            </View>
          ) : null}
          {!!commonItem.relatedServicesText && <View style={styles.addOnBox}><Text style={styles.addOnLabel}>Dịch vụ khách chọn thêm:</Text><Text style={styles.addOnValue}>{commonItem.relatedServicesText}</Text></View>}
          {commonItem.workSelections?.map((item, index) => <View key={`${item.label}-${index}`} style={styles.infoRow}><View style={styles.infoContent}><Text style={styles.infoLabel}>{item.label}</Text><Text style={styles.infoValue}>{item.value}</Text></View></View>)}

          {commonItem.notes ? (
            <View style={styles.notesHighlight}>
              <Text style={styles.notesHighlightTitle}>💬 Ghi chú đặc biệt từ gia chủ:</Text>
              <Text style={styles.notesHighlightContent}>{commonItem.notes}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>Thanh toán đơn hàng</Text>
          <View style={styles.financeRow}><Text style={styles.financeLabel}>Phương thức khách chọn:</Text><Text style={styles.financeValue}>{commonItem.paymentMethod === 'CASH' ? 'Tiền mặt' : commonItem.paymentMethod === 'BANK_TRANSFER_QR' ? 'Chuyển khoản QR' : commonItem.paymentMethod === 'WALLET' ? 'Ví khách hàng' : commonItem.paymentMethod || 'Chưa có thông tin'}</Text></View>
          <View style={styles.financeRow}><Text style={styles.financeLabel}>Tổng tiền đơn:</Text><Text style={styles.financeValue}>{commonItem.totalCustomerPaid.toLocaleString('vi-VN')}đ</Text></View>
          <Text style={styles.financeNote}>{commonItem.paymentStatus === 'PAID' ? 'Đơn đã được xác nhận thanh toán.' : commonItem.paymentMethod === 'CASH' ? isAssignment ? `Thu ${new Intl.NumberFormat('vi-VN').format(assignment?.cashCollectionAmount ?? 0)}đ từ khách cho phần việc của bạn và xác nhận đã thu khi hoàn thành. Hệ thống tự cộng lại 80% khi đơn hoàn tất.` : 'Khi nhận ca tiền mặt, ví phải đủ phần tiền đơn chia cho bạn và sẽ bị trừ khoản này. Thu phần tiền đó từ khách; khi hoàn thành đủ ảnh và xác nhận đã thu, hệ thống tự cộng lại 80% vào ví.' : 'Thanh toán chưa được xác nhận.'}</Text>
        </View>

        {assignment?.bookingStatus==='MATCHING' && <View style={styles.card}><Text>Đơn đang chờ đủ nhân viên xác nhận. Bạn có thể xem thông tin ca và chuẩn bị trước.</Text></View>}
        {/* Work Checklist (Only for accepted assignments) */}
        {isAssignment && assignment?.checklist && assignment.checklist.length > 0 && (
          <View style={styles.card}>
            <View style={styles.checklistHeader}>
              <Text style={styles.cardSectionTitle}>Hạng mục công việc (Checklist)</Text>
              <Text style={styles.checklistProgress}>
                {assignment.checklist.filter((c) => c.done).length}/{assignment.checklist.length} việc
              </Text>
            </View>
            <Text style={styles.checklistSub}>
              Đánh dấu các việc đã xong để đảm bảo chất lượng ca làm:
            </Text>

            <View style={styles.checklistWrap}>
              {assignment.checklist.map((item) => (
                <Pressable
                  key={item.id}
                  style={styles.checkItemRow}
                  onPress={() => handleToggleChecklist(item.id)}
                >
                  <View style={[styles.checkbox, item.done && styles.checkboxActive]}>
                    {item.done && <Text style={styles.checkboxCheck}>✓</Text>}
                  </View>
                  <Text
                    style={[styles.checkItemTitle, item.done && styles.checkItemTitleDone]}
                  >
                    {item.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Financial Breakdown */}
        <View style={styles.card}>
          <Text style={styles.cardSectionTitle}>Minh bạch thu nhập ca này</Text>
          <View style={styles.financeRow}>
            <Text style={styles.financeLabel}>Tổng tiền toàn đơn:</Text>
            <Text style={styles.financeValue}>
              {commonItem.totalCustomerPaid.toLocaleString('vi-VN')}đ
            </Text>
          </View>
          <View style={styles.financeRow}>
            <Text style={styles.financeLabel}>Phí nền tảng của bạn (20%):</Text>
            <Text style={styles.financeFee}>
              {commonItem.incomePendingPolicy ? 'Đang cập nhật' : '-'+commonItem.platformFee.toLocaleString('vi-VN')+'đ'}
            </Text>
          </View>
          <View style={[styles.financeRow, styles.financeTotalRow]}>
            <Text style={styles.financeTotalLabel}>{isAssignment ? 'Thu nhập ca của bạn:' : 'Thu nhập ước tính / nhân viên:'}</Text>
            <Text style={styles.financeTotalAmount}>
              {commonItem.incomePendingPolicy ? 'Đang cập nhật' : '+'+commonItem.netIncome.toLocaleString('vi-VN')+'đ'}
            </Text>
          </View>
          <Text style={styles.financeNote}>
            Thu nhập dự kiến bằng 80% phần tiền dịch vụ của bạn. Hệ thống tự ghi vào ví khi đơn hoàn tất đủ minh chứng; xem số tiền đã ghi có trong lịch sử ví.
          </Text>
        </View>

        {/* Emergency support */}
        <Pressable style={styles.helpRow} onPress={handleReportIssue}>
          <IconSymbol name="shield" size={18} color="#0369A1" />
          <Text style={styles.helpText}>Cần hỗ trợ sự cố khẩn cấp? Liên hệ Admin ngay</Text>
        </Pressable>
      </ScrollView>

      <CelebrationOverlay
        visible={completedCelebration}
        variant="complete"
        title="Hoàn thành ca xuất sắc!"
        subtitle="Đã lưu hoàn thành ca và minh chứng. Thu nhập sẽ được hệ thống tự động ghi có vào Ví của bạn."
        badgeText={assignment ? `Mã đơn: ${assignment.bookingCode}` : undefined}
        actionLabel="Tuyệt vời"
        onDone={() => setCompletedCelebration(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  notFoundContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  notFoundText: { fontSize: 16, color: BrandColors.gray700, marginBottom: 12, textAlign: 'center' },
  forbiddenIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  forbiddenTitle: { fontSize: 18, fontWeight: '900', color: '#DC2626' },
  forbiddenText: {
    fontSize: 13,
    color: BrandColors.gray600,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 300,
    marginBottom: 8,
  },
  backBtn: {
    backgroundColor: '#047857',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  backBtnText: { color: '#FFFFFF', fontWeight: '800' },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarCenter: { alignItems: 'center' },
  topBarTitle: { fontSize: 16, fontWeight: '900', color: BrandColors.gray900 },
  topBarSubtitle: { fontSize: 11, color: BrandColors.gray500, marginTop: 1 },

  content: { padding: 16, gap: 14, paddingBottom: 30 },

  openNoticeBanner: {
    backgroundColor: '#ECFDF5',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#10B981',
    gap: 10,
  },
  openNoticeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  openNoticeTitle: { fontSize: 15, fontWeight: '900', color: '#047857' },
  openNoticeDesc: { fontSize: 12, color: '#065F46', lineHeight: 18 },

  stepperCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  stepperHeader: { fontSize: 14, fontWeight: '900', color: BrandColors.gray900 },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  stepNodeWrap: { alignItems: 'center', width: 68 },
  stepNode: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNodeDone: { backgroundColor: '#10B981', borderColor: '#10B981' },
  stepNodeActive: { backgroundColor: '#047857', borderColor: '#047857' },
  stepNodeNum: { fontSize: 12, fontWeight: '800', color: BrandColors.gray500 },
  stepNodeNumActive: { color: '#FFFFFF' },
  stepNodeCheck: { fontSize: 14, fontWeight: '900', color: '#FFFFFF' },
  stepNodeTitle: { fontSize: 10, fontWeight: '700', color: BrandColors.gray400, marginTop: 4 },
  stepNodeTitleActive: { color: '#047857', fontWeight: '800' },
  stepLine: { flex: 1, height: 2, backgroundColor: '#E2E8F0', marginBottom: 16 },
  stepLineDone: { backgroundColor: '#10B981' },

  stepInstruction: {
    backgroundColor: '#ECFDF5',
    borderRadius: 10,
    padding: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#059669',
  },
  instructionTitle: { fontSize: 12, fontWeight: '800', color: '#047857' },
  instructionDesc: { fontSize: 11, color: '#065F46', marginTop: 2, lineHeight: 16 },

  primaryActionButton: {
    backgroundColor: '#047857',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#047857',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryActionText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  completedNotice: {
    backgroundColor: '#DCFCE7',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  completedNoticeText: { color: '#15803D', fontSize: 13, fontWeight: '800' },

  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  cardSectionTitle: { fontSize: 14, fontWeight: '900', color: BrandColors.gray900 },

  customerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  customerAvatar: { width: 48, height: 48, borderRadius: 24 },
  customerInfo: { flex: 1 },
  customerName: { fontSize: 15, fontWeight: '900', color: BrandColors.gray900 },
  customerPhone: { fontSize: 12, color: BrandColors.gray600, marginTop: 2 },
  customerDist: { fontSize: 11, color: '#2563EB', fontWeight: '700', marginTop: 1 },
  contactButtons: { gap: 6 },
  contactBtnCall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BrandColors.primaryDark,
    borderColor: BrandColors.primaryDark,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  contactBtnCallText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  contactBtnChat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  contactBtnChatText: { color: '#047857', fontSize: 11, fontWeight: '800' },

  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  infoIcon: { fontSize: 16, marginTop: 2 },
  infoContent: { flex: 1 },
  infoLabel: { fontSize: 11, color: BrandColors.gray500 },
  infoValue: { fontSize: 13, fontWeight: '800', color: BrandColors.gray900, marginTop: 1 },
  infoSubValue: { fontSize: 11, color: BrandColors.gray500, marginTop: 1 },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    paddingVertical: 9,
    marginTop: 4,
  },
  mapButtonText: { fontSize: 12, fontWeight: '800', color: '#1D4ED8' },

  serviceDetailHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  serviceIconSmall: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceTitleBig: { fontSize: 15, fontWeight: '900', color: BrandColors.gray900 },
  packageSubtitle: { fontSize: 12, color: BrandColors.gray600, marginTop: 2 },
  addOnBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#3B82F6',
  },
  addOnLabel: { fontSize: 11, color: BrandColors.gray500 },
  addOnValue: { fontSize: 12, fontWeight: '700', color: BrandColors.gray800, marginTop: 2 },
  notesHighlight: {
    backgroundColor: '#FEFCE8',
    borderRadius: 10,
    padding: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#F59E0B',
  },
  notesHighlightTitle: { fontSize: 11, fontWeight: '800', color: '#92400E' },
  notesHighlightContent: { fontSize: 12, color: '#78350F', marginTop: 3, lineHeight: 16 },

  checklistHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  checklistProgress: {
    fontSize: 11,
    fontWeight: '800',
    color: '#047857',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  checklistSub: { fontSize: 11, color: BrandColors.gray500, marginTop: -4 },
  checklistWrap: { gap: 8, marginTop: 4 },
  checkItemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxActive: { backgroundColor: '#047857', borderColor: '#047857' },
  checkboxCheck: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  checkItemTitle: { fontSize: 13, color: BrandColors.gray800, flex: 1 },
  checkItemTitleDone: {
    textDecorationLine: 'line-through',
    color: BrandColors.gray400,
  },

  financeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  financeLabel: { fontSize: 12, color: BrandColors.gray600 },
  financeValue: { fontSize: 13, fontWeight: '700', color: BrandColors.gray800 },
  financeFee: { fontSize: 13, fontWeight: '700', color: '#DC2626' },
  financeTotalRow: {
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 8,
    marginTop: 4,
  },
  financeTotalLabel: { fontSize: 13, fontWeight: '900', color: BrandColors.gray900 },
  financeTotalAmount: { fontSize: 17, fontWeight: '900', color: '#047857' },
  financeNote: { fontSize: 11, color: BrandColors.gray500, fontStyle: 'italic', marginTop: 2 },

  helpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  helpText: { fontSize: 12, color: '#0369A1', fontWeight: '700' },
});
