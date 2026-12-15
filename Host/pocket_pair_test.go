package main

import (
	"net"
	"testing"
)

func TestPocketLocalAddresses(t *testing.T) {
	preferred := net.ParseIP("2001:db8:1::12")
	for _, tc := range []struct {
		address string
		keep    bool
	}{
		{"192.0.2.42", true},
		{"192.168.0.2", true},
		{"fd00::20", true},
		{"2001:db8:1::12", true},
		{"2001:db8:1::13", false},
	} {
		ip := net.ParseIP(tc.address)
		if usableLocalIP(ip, preferred) != tc.keep {
			t.Errorf("unexpected filter result for %s", tc.address)
		}
		if !usableLocalIP(ip, nil) {
			t.Errorf("fallback should keep %s when the OS has no default IPv6 source", tc.address)
		}
	}
}
