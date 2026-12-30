package parking_test

import (
	"context"
	"strings"
	"sync"
	"testing"
)

func TestPayEntryAtomicIdempotentAndStillParked(t *testing.T) {
	ctx := context.Background()
	_, svc, _ := openParking(t)
	id := strings.Repeat("a", 32)
	paid, err := svc.PayEntry(ctx, id, "", "motor", 2000, 5000, "Kasir", "pagi")
	if err != nil {
		t.Fatal(err)
	}
	if paid.Total != 2000 || paid.Change != 3000 || paid.Ticket.ExitedAt != "" || paid.Ticket.ID != id {
		t.Fatalf("invalid entry receipt: %+v", paid)
	}
	if err := svc.UpdateTariffs(ctx, 3000, 7000); err != nil {
		t.Fatal(err)
	}
	retry, err := svc.PayEntry(ctx, id, "", "motor", 2000, 5000, "Kasir", "pagi")
	if err != nil || retry.PaidAt != paid.PaidAt {
		t.Fatalf("retry failed after tariff change: %+v %v", retry, err)
	}
	if _, err := svc.PayEntry(ctx, id, "", "motor", 3000, 5000, "Kasir", "pagi"); err == nil {
		t.Fatal("conflicting request accepted")
	}
	if _, err := svc.PayEntry(ctx, strings.Repeat("b", 32), "", "motor", 3000, 5000, "Kasir", "pagi"); err != nil {
		t.Fatalf("second anonymous ticket failed: %v", err)
	}
	active, err := svc.ListActive(ctx)
	if err != nil || len(active) != 2 {
		t.Fatalf("paid entries should still be parked: %+v %v", active, err)
	}
	payments, err := svc.ListPayments(ctx)
	if err != nil || len(payments) != 2 {
		t.Fatalf("wrong receipt count: %+v %v", payments, err)
	}
}

func TestPayEntryRejectsStaleRateAndRollsBackOnFailure(t *testing.T) {
	ctx := context.Background()
	db, svc, _ := openParking(t)
	if _, err := svc.PayEntry(ctx, strings.Repeat("c", 32), "", "mobil", 3000, 10000, "Kasir", "pagi"); err == nil || !strings.Contains(err.Error(), "TARIFF_CHANGED") {
		t.Fatalf("stale rate accepted: %v", err)
	}
	if _, err := db.Exec(`CREATE TRIGGER fail_entry_payment BEFORE INSERT ON parking_payments BEGIN SELECT RAISE(ABORT, 'simulated failure'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PayEntry(ctx, strings.Repeat("d", 32), "AB 1234 CD", "mobil", 5000, 10000, "Kasir", "pagi"); err == nil {
		t.Fatal("expected transaction failure")
	}
	for _, table := range []string{"parking_tickets", "parking_ticket_details", "parking_payments"} {
		var count int
		if err := db.QueryRow("SELECT COUNT(*) FROM " + table).Scan(&count); err != nil {
			t.Fatal(err)
		}
		if count != 0 {
			t.Fatalf("partial sale persisted in %s", table)
		}
	}
}

func TestPayEntryConcurrentRetryAndPlateValidation(t *testing.T) {
	ctx := context.Background()
	_, svc, _ := openParking(t)
	id := strings.Repeat("e", 32)
	var wg sync.WaitGroup
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := svc.PayEntry(ctx, id, "ab 1234 cd", "mobil", 5000, 10000, "Kasir", "siang"); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	payments, err := svc.ListPayments(ctx)
	if err != nil || len(payments) != 1 || payments[0].Ticket.Plate != "AB 1234 CD" {
		t.Fatalf("duplicate or invalid entry: %+v %v", payments, err)
	}
	if _, err := svc.PayEntry(ctx, strings.Repeat("f", 32), "AB 1234 CD", "mobil", 5000, 10000, "Kasir", "siang"); err == nil {
		t.Fatal("duplicate active plate accepted")
	}
	if _, err := svc.PayEntry(ctx, "invalid", "", "mobil", 5000, 10000, "Kasir", "siang"); err == nil {
		t.Fatal("invalid request ID accepted")
	}
	if _, err := svc.PayEntry(ctx, strings.Repeat("1", 32), "", "motor", 2000, 1000, "Kasir", "siang"); err == nil {
		t.Fatal("underpayment accepted")
	}
}
