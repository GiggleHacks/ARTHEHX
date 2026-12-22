//go:build unix

package server

import "syscall"

// diskSpace reports the filesystem total and available bytes for path.
// Returns zeros when the filesystem cannot be stat'd.
func diskSpace(path string) (total, free uint64) {
	if path == "" {
		path = "."
	}
	var st syscall.Statfs_t
	if err := syscall.Statfs(path, &st); err != nil {
		return 0, 0
	}
	bsize := uint64(st.Bsize)
	return st.Blocks * bsize, st.Bavail * bsize
}
