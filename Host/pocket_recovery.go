// SPDX-License-Identifier: GPL-3.0-only

package main

import (
	"context"
	"errors"
	"time"
)

// A recovery key comes from an authenticated WebRTC channel. It can only
// request a fresh encrypted handshake or revoke the existing session. No
// signaling room, ICE allocation or capture is needed while the phone sleeps.
type pocketRecovery struct {
	room, previous *pocketRoom
	last           string
}

var errPhoneClosed = errors.New("phone closed")

func (r *pocketRecovery) request(mailbox *pocketRoom, reply pocketReply) (*pocketRoom, error) {
	var value string
	if reply.Closed != "" && mailbox.open("close", reply.Closed, &value) == nil && value == "end" {
		return nil, errPhoneClosed
	}
	if reply.Box == "" || mailbox.open("wake", reply.Box, &value) != nil || value == r.last {
		return nil, nil
	}
	key, err := b64.DecodeString(value)
	if err != nil || len(key) != 32 || b64.EncodeToString(key) != value {
		return nil, nil
	}
	attempt := roomForKey(mailbox.origin, key)
	if attempt.id == mailbox.id {
		return nil, nil
	}
	r.last = value
	// If the last welcome was lost, keep the phone's actual key as the
	// fallback until it acknowledges a new one.
	r.room, r.previous = mailbox, nil
	return attempt, nil
}

func (r *pocketRecovery) wait(ctx context.Context) (*pocketRoom, error) {
	started := time.Now()
	for {
		for _, mailbox := range []*pocketRoom{r.room, r.previous} {
			if mailbox == nil {
				continue
			}
			reply, err := mailbox.api(ctx, "resume", "", "")
			if err != nil {
				continue
			}
			if next, err := r.request(mailbox, reply); err != nil || next != nil {
				return next, err
			}
		}
		pause := 800 * time.Millisecond
		if time.Since(started) > 15*time.Second {
			pause = 3 * time.Second
		}
		if time.Since(started) > 2*time.Minute {
			pause = 12 * time.Second
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(pause):
		}
	}
}

// Best effort if a sleeping phone cannot receive "ended". The parent pipe
// always revokes the actual grant locally, whether or not the signal arrives.
func (r *pocketRecovery) end() {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	for _, m := range []*pocketRoom{r.room, r.previous} {
		if m == nil {
			continue
		}
		box, _ := m.seal("close", "end")
		_, err := m.api(ctx, "resume", "close", box)
		if errors.Is(err, signalUnavailable) && ctx.Err() == nil {
			_, _ = m.api(ctx, "resume", "close", box)
		}
	}
}
