import Constants from 'expo-constants';
import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';
import { operationRequest } from './operations';
export type CallAction = 'ACCEPT' | 'DECLINE' | 'END';
export type BookingCall = { id: number; bookingId: number; conversationId: number; callerId: number; calleeId: number; status: 'RINGING' | 'ACCEPTED' | 'ENDED' | 'DECLINED' | 'MISSED' };
export type IncomingBookingCall = Pick<BookingCall, 'id' | 'bookingId' | 'conversationId' | 'callerId' | 'status'>;
export type CallCredentials = { serverUrl: string; token: string };
// Booking service checks the current assignment and booking again when creating the call.
export const canCallBooking = (status?: string) => status !== undefined &&
  ['CONFIRMED', 'ACCEPTED', 'STAFF_ASSIGNED', 'IN_PROGRESS'].includes(status);
export const supportsNativeCalls = () => Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient' && !!(NativeModules.WebRTCModule || TurboModuleRegistry.get('WebRTCModule'));
export const getCall = (id: string, signal?: AbortSignal) => operationRequest<BookingCall>('booking', '/calls/' + id, 'GET', undefined, signal);
export const callAction = (id: string, action: CallAction, signal?: AbortSignal) => operationRequest<BookingCall>('booking', '/calls/' + id, 'PATCH', { action }, signal);
export const getCallCredentials = (id: string, signal: AbortSignal) => operationRequest<CallCredentials>('booking', `/calls/${id}/token`, 'POST', undefined, signal);
export const callKey = () => 'call-' + Date.now() + '-' + Math.random().toString(36).slice(2);
