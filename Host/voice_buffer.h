// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <string.h>

// Signed 16-bit mono at 24 kHz. Capacity is a limit, not a startup delay.
// The Mac pulls 20 ms at a time. WebRTC can deliver several packets at once,
// and the optional native client can send a different number of samples.
enum { voiceFrame = 960, voiceCapacity = 30 * voiceFrame };
typedef struct {
    uint8_t samples[voiceCapacity];
    size_t head, count;
} VoiceBuffer;

// The caller serializes access. On overload, discard the oldest whole samples
// so a network stall cannot build up seconds of delayed speech.
static inline size_t voiceWrite(VoiceBuffer *b, const void *pcm, size_t n) {
    size_t overflow = b->count + n > voiceCapacity ? b->count + n - voiceCapacity : 0;
    if (overflow) {
        b->head = (b->head + overflow) % voiceCapacity;
        b->count -= overflow;
    }
    size_t tail = (b->head + b->count) % voiceCapacity;
    size_t first = n < voiceCapacity - tail ? n : voiceCapacity - tail;
    memcpy(b->samples + tail, pcm, first);
    memcpy(b->samples, (const uint8_t *)pcm + first, n - first);
    b->count += n;
    return overflow;
}

static inline size_t voiceRead(VoiceBuffer *b, void *dest) {
    size_t n = b->count < voiceFrame ? b->count : voiceFrame;
    size_t first = n < voiceCapacity - b->head ? n : voiceCapacity - b->head;
    memcpy(dest, b->samples + b->head, first);
    memcpy((uint8_t *)dest + first, b->samples, n - first);
    memset((uint8_t *)dest + n, 0, voiceFrame - n);
    b->head = (b->head + n) % voiceCapacity;
    b->count -= n;
    return n;
}
