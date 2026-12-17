import React, { useMemo } from 'react';
import { Pressable, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { SvgXml } from 'react-native-svg';
import { ChatRepository } from '@/data/connectedChatRepository';
import { useChatInbox } from '@/hooks/use-chat-inbox';

const messageSvg = (color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;

/** Resolve an authorized conversation at render and again at press time. Never route a booking ID as a chat ID. */
export function BookingChatLink({ bookingId, staffId, style, textStyle, label = 'Nhắn tin', showIcon = false, iconColor = '#047857' }: {
  bookingId?: string;
  staffId?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  label?: string;
  showIcon?: boolean;
  iconColor?: string;
}) {
  'use no memo'; // Resolve live repository access when the subscribed inbox changes.
  const router = useRouter();
  const { actor, conversations } = useChatInbox();
  const resolve = () => ChatRepository.resolveForBooking(bookingId, actor, staffId);
  const access = useMemo(() => ChatRepository.resolveForBooking(bookingId, actor, staffId, conversations), [bookingId, staffId, actor, conversations]);
  const enabled = access.kind === 'READY';
  const disabledLabel = access.kind === 'UNAUTHENTICATED' ? 'Đăng nhập để nhắn tin' :
    access.kind === 'FORBIDDEN' ? 'Không có quyền chat' : 'Chưa mở chat';
  return (
    <Pressable style={[style, !enabled && { opacity: 0.5 }]} disabled={!enabled}
      accessibilityRole="button" accessibilityState={{ disabled: !enabled }}
      accessibilityLabel={enabled ? label : access.reason}
      onPress={() => {
        const latest = resolve();
        if (latest.kind === 'READY') router.push({ pathname: '/chat/[id]', params: { id: latest.conversation.id } });
        else void ChatRepository.loadList(actor).catch(() => {});
      }}>
      {showIcon && <SvgXml xml={messageSvg(iconColor)} width={14} height={14} />}
      <Text style={textStyle} numberOfLines={1}>{enabled ? label : disabledLabel}</Text>
    </Pressable>
  );
}
