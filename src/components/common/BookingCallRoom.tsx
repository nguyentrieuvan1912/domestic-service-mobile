import type { CallCredentials } from '@/api/bookingCalls';

export interface BookingCallRoomProps extends CallCredentials {
  busy: boolean;
  onEnd: () => void;
  onStatus: (status: string) => void;
  onError: (error: string) => void;
}

export default function BookingCallRoom(_props: BookingCallRoomProps) {
  return null;
}
