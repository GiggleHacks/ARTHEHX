//go:build !unix

package server

// diskSpace is unavailable on this platform; the workspace storage card shows
// directory sizes without the disk total/free bar.
func diskSpace(string) (total, free uint64) { return 0, 0 }
