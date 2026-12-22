package server

import (
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"time"
)

// workspaceStorageEntry is one top-level directory under the ARTEX data dir
// (traffic, tasks, transcripts, ...).
type workspaceStorageEntry struct {
	Name  string `json:"name"`
	Bytes int64  `json:"bytes"`
}

type workspaceStorageResponse struct {
	DataBytes      int64                   `json:"data_bytes"`
	TrafficBytes   int64                   `json:"traffic_bytes"`
	DiskTotalBytes uint64                  `json:"disk_total_bytes"`
	DiskFreeBytes  uint64                  `json:"disk_free_bytes"`
	Entries        []workspaceStorageEntry `json:"entries"`
	UpdatedAt      time.Time               `json:"updated_at"`
}

// GET /api/workspace/storage reports how much disk space ARTEX's runtime data
// uses per top-level directory, plus the disk's total/free space. The workspace
// file manager deliberately hides internal directories such as traffic/_index
// and transcripts, so this is the one place that can show their real cost.
func (s *Server) wsStorage(w http.ResponseWriter, r *http.Request) {
	root := s.m.dir
	entries := make([]workspaceStorageEntry, 0, 12)
	var dataBytes int64
	if dirEntries, err := os.ReadDir(root); err == nil {
		for _, e := range dirEntries {
			if e.Type()&os.ModeSymlink != 0 {
				continue
			}
			size := int64(0)
			full := filepath.Join(root, e.Name())
			if e.IsDir() {
				size = treeSizeBytes(full)
			} else if info, err := e.Info(); err == nil {
				size = info.Size()
			}
			dataBytes += size
			entries = append(entries, workspaceStorageEntry{Name: e.Name(), Bytes: size})
		}
	}
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].Bytes != entries[j].Bytes {
			return entries[i].Bytes > entries[j].Bytes
		}
		return entries[i].Name < entries[j].Name
	})
	var trafficBytes int64
	for _, e := range entries {
		if e.Name == "traffic" {
			trafficBytes = e.Bytes
			break
		}
	}
	diskTotal, diskFree := diskSpace(root)
	writeJSON(w, 200, workspaceStorageResponse{
		DataBytes:      dataBytes,
		TrafficBytes:   trafficBytes,
		DiskTotalBytes: diskTotal,
		DiskFreeBytes:  diskFree,
		Entries:        entries,
		UpdatedAt:      time.Now().UTC(),
	})
}

// treeSizeBytes sums regular file sizes below root without following symlinks.
func treeSizeBytes(root string) int64 {
	var total int64
	_ = filepath.WalkDir(root, func(_ string, d fs.DirEntry, err error) error {
		if err != nil {
			// A transient or permission error on one subtree must not make the
			// whole storage card fail; report what can be measured.
			if d != nil && d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			return nil
		}
		if info, ierr := d.Info(); ierr == nil {
			total += info.Size()
		}
		return nil
	})
	return total
}
