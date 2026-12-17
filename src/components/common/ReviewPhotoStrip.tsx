import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { remoteImageSource } from '@/utils/image-source';
import { CommunityMediaViewer, type DisplayMedia } from '@/components/community/CommunityMediaGallery';

export function ReviewPhotoStrip({
  images,
  size = 64,
  onRemove,
}: {
  images?: string[];
  size?: number;
  onRemove?: (index: number) => void;
}) {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const items = (images ?? []).filter(Boolean);
  if (!items.length) return null;

  const displayMedia: DisplayMedia[] = items.map(uri => ({ uri, type: 'image' }));

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        style={styles.strip}
      >
        {items.map((uri, index) => (
          <View key={`${uri}-${index}`} style={[styles.itemWrap, { width: size, height: size }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Xem ảnh đánh giá ${index + 1}`}
              onPress={() => setViewerIndex(index)}
              style={({ pressed }) => [styles.thumbBtn, { width: size, height: size }, pressed && styles.pressed]}
            >
              <Image source={remoteImageSource(uri)} style={styles.thumb} resizeMode="cover" />
            </Pressable>
            {onRemove && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Xóa ảnh ${index + 1}`}
                hitSlop={6}
                onPress={() => onRemove(index)}
                style={styles.removeBtn}
              >
                <Text style={styles.removeText}>×</Text>
              </Pressable>
            )}
          </View>
        ))}
      </ScrollView>

      <Modal
        visible={viewerIndex !== null}
        animationType="fade"
        transparent={false}
        onRequestClose={() => setViewerIndex(null)}
      >
        {viewerIndex !== null && (
          <CommunityMediaViewer
            media={displayMedia}
            index={viewerIndex}
            onIndex={setViewerIndex}
            onClose={() => setViewerIndex(null)}
          />
        )}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  strip: {
    marginTop: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  itemWrap: {
    position: 'relative',
  },
  thumbBtn: {
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F1F5F9',
  },
  pressed: {
    opacity: 0.85,
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  removeBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 15,
  },
});
