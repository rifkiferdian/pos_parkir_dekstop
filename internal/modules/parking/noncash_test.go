package parking_test

import (
	"context"
	"strings"
	"testing"

	"parkingpos/internal/infrastructure/database"
	"parkingpos/internal/modules/parking"
)

func TestNoncashReferencePersistsAndRetryIsIdempotent(t *testing.T) {
	ctx := context.Background()
	db, svc, path := openParking(t)
	id := strings.Repeat("1", 32)
	p, err := svc.PayEntryWithMethod(ctx, id, "", "motor", 2000, 2000, "Kasir", "pagi", "noncash", " 12344fr ")
	if err != nil {
		t.Fatal(err)
	}
	if p.Method != "noncash" || p.Reference != "12344fr" || p.Tendered != 2000 || p.Change != 0 {
		t.Fatalf("wrong noncash receipt: %+v", p)
	}
	retry, err := svc.PayEntryWithMethod(ctx, id, "", "motor", 2000, 2000, "Kasir", "pagi", "noncash", "12344fr")
	if err != nil || retry.PaidAt != p.PaidAt {
		t.Fatalf("retry failed: %+v %v", retry, err)
	}
	if _, err := svc.PayEntryWithMethod(ctx, id, "", "motor", 2000, 2000, "Kasir", "pagi", "noncash", "other"); err == nil {
		t.Fatal("same ID accepted a different reference")
	}
	if _, err := svc.PayEntryWithMethod(ctx, strings.Repeat("2", 32), "", "motor", 2000, 2000, "Kasir", "pagi", "noncash", "12344FR"); err == nil {
		t.Fatal("reference reused in a new transaction")
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	db, err = database.Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	items, err := parking.NewService(parking.NewRepository(db)).ListPayments(ctx)
	if err != nil || len(items) != 1 || items[0].Reference != "12344fr" || items[0].Method != "noncash" {
		t.Fatalf("reference not persisted: %+v %v", items, err)
	}
}

func TestNoncashValidationAndRollback(t *testing.T) {
	ctx := context.Background()
	db, svc, _ := openParking(t)
	for _, test := range []struct {
		method, reference string
		amount            int64
	}{
		{"noncash", "", 2000}, {"noncash", "   ", 2000}, {"noncash", strings.Repeat("x", 81), 2000},
		{"noncash", "ab\ncd", 2000}, {"noncash", "ref", 3000}, {"cash", "unexpected", 2000}, {"unsupported", "ref", 2000},
	} {
		if _, err := svc.PayEntryWithMethod(ctx, strings.Repeat("3", 32), "", "motor", 2000, test.amount, "Kasir", "pagi", test.method, test.reference); err == nil {
			t.Fatalf("invalid payment accepted: %+v", test)
		}
	}
	if _, err := db.Exec(`CREATE TRIGGER fail_noncash BEFORE INSERT ON parking_payments BEGIN SELECT RAISE(ABORT, 'simulated failure'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.PayEntryWithMethod(ctx, strings.Repeat("4", 32), "", "motor", 2000, 2000, "Kasir", "pagi", "noncash", "VALID-REF"); err == nil {
		t.Fatal("expected payment failure")
	}
	var count int
	if err := db.QueryRow("SELECT COUNT(*) FROM parking_tickets").Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatal("failed noncash payment left an orphan ticket")
	}
}
