package main

import (
	"context"
	"errors"
	"flag"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"famplan/internal/app"
	"famplan/internal/sqlite"
)

func main() {
	addr := flag.String("addr", envOr("FAMPLAN_ADDR", ":8080"), "HTTP listen address")
	dbPath := flag.String("db", envOr("FAMPLAN_DB", "famplan.db"), "SQLite database path")
	resetDB := flag.Bool("reset-db", envBool("FAMPLAN_RESET_DB"), "destructively recreate the current SQLite schema")
	flag.Parse()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	db, err := sqlite.Open(ctx, *dbPath, *resetDB)
	if err != nil {
		slog.Error("open database", "error", err)
		os.Exit(1)
	}
	defer func() {
		if err := db.Close(); err != nil {
			slog.Error("close database", "error", err)
		}
	}()
	if err := sqlite.Seed(ctx, db); err != nil {
		slog.Error("seed database", "error", err)
		os.Exit(1)
	}

	handler, err := app.NewHandlerWithConfig(db, app.Config{
		JWTSecret: envOr("FAMPLAN_JWT_SECRET", app.DefaultJWTSecret),
		JWTTTL:    24 * time.Hour,
	})
	if err != nil {
		slog.Error("configure application", "error", err)
		os.Exit(1)
	}

	server := &http.Server{
		Addr:              *addr,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}

	serverErr := make(chan error, 1)
	go func() {
		slog.Info("Famplan listening", "addr", *addr, "database", *dbPath)
		serverErr <- server.ListenAndServe()
	}()

	select {
	case err := <-serverErr:
		if !errors.Is(err, http.ErrServerClosed) {
			slog.Error("HTTP server stopped", "error", err)
			os.Exit(1)
		}
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			slog.Error("shutdown HTTP server", "error", err)
			os.Exit(1)
		}
	}
}

func envOr(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func envBool(name string) bool {
	return os.Getenv(name) == "1" || os.Getenv(name) == "true"
}
