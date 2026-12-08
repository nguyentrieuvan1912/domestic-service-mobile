export type BookingQrIntent = { id: number; bookingId?: number | null; amount: number; amountReceived: number; status: string; qrCode: string | null; accountNumber: string | null; accountName: string | null; bankBin?: string | null; description: string; expiresAt: string };
type Request = <T>(service: string, path: string, method?: string, body?: unknown, signal?: AbortSignal) => Promise<T>;

export function confirmedPayment(booking: { status: string; paymentStatus: string }): boolean {
  return booking.paymentStatus === 'PAID'
    && ['PENDING', 'MATCHING', 'STAFF_ASSIGNED', 'ASSIGNED', 'ACCEPTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED'].includes(booking.status);
}

export function walletBalanceRejected(error: unknown): boolean {
  return error instanceof Error && error.message === 'Số dư ví không đủ. Vui lòng nạp thêm tiền.';
}

export function needsBookingQr(intent: BookingQrIntent | null, now = Date.now()): boolean {
  return !intent || intent.status === 'CREATING'
    || (intent.amountReceived === 0 && intent.status !== 'PAID'
      && (['EXPIRED', 'CANCELLED'].includes(intent.status) || Date.parse(intent.expiresAt) <= now));
}

/** Only QR collection is automatic. Wallet debits still require an explicit customer action. */
export async function prepareBookingQr(booking: { id: string; status: string; paymentMethod: string }, existing: BookingQrIntent | null, request: Request, signal?: AbortSignal): Promise<BookingQrIntent | null> {
  if (booking.status !== 'AWAITING_PAYMENT' || booking.paymentMethod !== 'BANK_TRANSFER_QR') return null;
  if (!needsBookingQr(existing)) return existing;
  // Finance pins the amount to the booking and reuses its durable booking-specific provider intent.
  const result = await request<{ topup?: BookingQrIntent }>('finance', `/customer/bookings/${booking.id}/pay?method=BANK_TRANSFER_QR`, 'POST', undefined, signal);
  return result.topup || null;
}
