//go:build softwaremedia && cgo

package main

import "testing"

func TestSoftwareCodec(t *testing.T) { checkMedia(t, softwareMedia(nil)) }
