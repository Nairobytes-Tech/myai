//go:build softwaremedia && cgo

package main

func newMedia() remoteMedia { return softwareMedia(windowsFrame) }
