package parking_test

import (
	"context"
	"path/filepath"
	"testing"

	"parkingpos/internal/infrastructure/database"
	"parkingpos/internal/modules/parking"
)

func TestCheckInPersistsAndPreventsDuplicateActivePlate(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "parking.db")
	db, err := database.Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	svc := parking.NewService(parking.NewRepository(db))
	if _, err := svc.CheckIn(ctx, "AB 1234 CD", "truk"); err == nil {
		t.Fatal("invalid vehicle accepted")
	}
	if _, err := svc.CheckIn(ctx, "  ab   1234 cd ", "mobil"); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.CheckIn(ctx, "AB 1234 CD", "mobil"); err == nil {
		t.Fatal("duplicate plate accepted")
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	db, err = database.Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	tickets, err := parking.NewService(parking.NewRepository(db)).ListActive(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(tickets) != 1 || tickets[0].Plate != "AB 1234 CD" {
		t.Fatalf("unexpected persisted tickets: %+v", tickets)
	}
}
