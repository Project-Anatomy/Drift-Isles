// SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
// SPDX-License-Identifier: MIT OR CC0-1.0

// Package main serves the Drift Isles web build in a read-only OCI container.
package main

import (
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	if os.Geteuid() == 0 {
		log.Fatal("Run Drift Isles as an unprivileged user.")
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	files := http.FileServer(http.Dir("/site"))
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.URL.Path != "/" && r.URL.Path[len(r.URL.Path)-1] == '/' {
			http.NotFound(w, r)
			return
		}
		files.ServeHTTP(w, r)
	})
	server := http.Server{
		Addr:              ":8080",
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	log.Fatal(server.ListenAndServe())
}
