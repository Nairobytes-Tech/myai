// SPDX-License-Identifier: GPL-3.0-only
#include "../voice_buffer.h"
#include <assert.h>

// Deterministic fake network and device clocks. No audio device is opened.
int main(void) {
    VoiceBuffer b = {0};
    uint8_t packet[voiceFrame], out[voiceFrame];
    size_t sent = 0, heard = 0;
    // Start smoothly, deliver in progressively larger bursts, then recover.
    int bursts[] = {1, 5, 10, 20, 1};
    for (size_t i = 0; i < sizeof(bursts) / sizeof(*bursts); i++) {
        for (int sec = 0; sec < 5; sec++) {
            int f = 0;
            while (f < 50) {
                int n = bursts[i] < 50 - f ? bursts[i] : 50 - f;
                for (int k = 0; k < n; k++) {
                    memset(packet, ++sent % 251, voiceFrame);
                    assert(voiceWrite(&b, packet, sizeof(packet)) == 0);
                }
                for (int k = 0; k < n; k++) {
                    memset(packet, ++heard % 251, voiceFrame);
                    assert(voiceRead(&b, out) == voiceFrame);
                    assert(!memcmp(out, packet, voiceFrame));
                }
                f += n;
            }
        }
    }
    assert(sent == 1250 && heard == sent && !b.count);
    // An underrun emits silence, even when the previous read was nonzero.
    assert(voiceRead(&b, out) == 0);
    for (int i = 0; i < voiceFrame; i++) assert(!out[i]);
    // Arbitrary native chunk sizes, including samples crossing the end.
    b.head = voiceCapacity - 16;
    memset(packet, 19, sizeof(packet));
    assert(!voiceWrite(&b, packet, 72));
    assert(!voiceWrite(&b, packet, voiceFrame));
    assert(voiceRead(&b, out) == voiceFrame && !memcmp(out, packet, voiceFrame));
    assert(voiceRead(&b, out) == 72);
    for (int i = 0; i < voiceFrame; i++) assert(out[i] == (i < 72 ? 19 : 0));
    // Excess data loses the oldest packet, never the next live phrase.
    int limit = voiceCapacity / voiceFrame;
    for (int i = 0; i <= limit; i++) {
        memset(packet, i, sizeof(packet));
        assert(voiceWrite(&b, packet, voiceFrame) == (i == limit ? voiceFrame : 0));
    }
    for (int i = 1; i <= limit; i++) {
        assert(voiceRead(&b, out) == voiceFrame);
        for (int j = 0; j < voiceFrame; j++) assert(out[j] == i);
    }
    return 0;
}
