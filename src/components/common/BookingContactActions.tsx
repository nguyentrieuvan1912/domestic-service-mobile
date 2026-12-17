import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BrandColors } from '@/constants/theme';
import { BookingCallButton } from './BookingCallButton';
import { BookingChatLink } from './BookingChatLink';

export function BookingContactActions({ bookingId, staffId, callDisabled }: {
  bookingId: string;
  staffId: string;
  callDisabled: boolean;
}) {
  return (
    <View style={styles.stack}>
      <BookingCallButton
        bookingId={bookingId}
        staffId={staffId}
        disabled={callDisabled}
        style={[styles.button, styles.callButton]}
        textStyle={styles.callText}
        iconColor="#FFFFFF"
      />
      <BookingChatLink
        bookingId={bookingId}
        staffId={staffId}
        label="Nhắn tin"
        showIcon
        iconColor={BrandColors.primaryDark}
        style={[styles.button, styles.chatButton]}
        textStyle={styles.chatText}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    width: 112,
    gap: 8,
  },
  button: {
    width: '100%',
    height: 36,
    minHeight: 36,
    paddingHorizontal: 10,
    paddingVertical: 0,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  callButton: {
    backgroundColor: BrandColors.primaryDark,
    borderWidth: 1,
    borderColor: BrandColors.primaryDark,
  },
  callText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  chatButton: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  chatText: {
    color: BrandColors.primaryDark,
    fontSize: 12,
    fontWeight: '700',
  },
});
