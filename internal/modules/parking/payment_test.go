package parking_test

import (
	"context"
	"database/sql"
	"path/filepath"
	"sync"
	"testing"

	"parkingpos/internal/infrastructure/database"
	"parkingpos/internal/modules/parking"
)

func openParking(t *testing.T) (*sql.DB, *parking.Service, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "parking.db")
	db, err := database.Open(context.Background(), path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	return db, parking.NewService(parking.NewRepository(db)), path
}

func TestPaymentSnapshotChangeAndPersistence(t *testing.T) {
	ctx := context.Background()
	db, svc, path := openParking(t)
	ticket, err := svc.CreateTicket(ctx, "AB 1111 CD", "mobil", "Kasir Pagi", "pagi")
	if err != nil {
		t.Fatal(err)
	}
	if ticket.RateAmount != 5000 {
		t.Fatalf("initial fee = %d", ticket.RateAmount)
	}
	if err := svc.UpdateTariffs(ctx, 3000, 7000); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Checkout(ctx, ticket.ID, 4999, "Kasir Siang", "siang"); err == nil {
		t.Fatal("underpayment accepted")
	}
	active, err := svc.ListActive(ctx)
	if err != nil || len(active) != 1 || active[0].RateAmount != 5000 {
		t.Fatalf("snapshot changed or ticket closed: %+v %v", active, err)
	}
	payment, err := svc.Checkout(ctx, ticket.ID, 10000, "Kasir Siang", "siang")
	if err != nil {
		t.Fatal(err)
	}
	if payment.Total != 5000 || payment.Change != 5000 || payment.Ticket.ExitedAt == "" || payment.Shift != "siang" || payment.Ticket.EntryShift != "pagi" {
		t.Fatalf("wrong receipt: %+v", payment)
	}
	retry, err := svc.Checkout(ctx, ticket.ID, 10000, "Kasir Siang", "siang")
	if err != nil || retry.PaidAt != payment.PaidAt {
		t.Fatalf("retry did not return original receipt: %v", err)
	}
	if _, err := svc.Checkout(ctx, ticket.ID, 20000, "Kasir Siang", "siang"); err == nil {
		t.Fatal("conflicting duplicate accepted")
	}
	newTicket, err := svc.CreateTicket(ctx, "AB 1111 CD", "mobil", "Kasir Siang", "siang")
	if err != nil || newTicket.RateAmount != 7000 {
		t.Fatalf("plate not released or new fee incorrect: %+v %v", newTicket, err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	db, err = database.Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	payments, err := parking.NewService(parking.NewRepository(db)).ListPayments(ctx)
	if err != nil || len(payments) != 1 || payments[0].Total != 5000 || payments[0].Cashier != "Kasir Siang" {
		t.Fatalf("receipt not persisted: %+v %v", payments, err)
	}
}

func TestPaymentFailureRollsBackVehicleExit(t *testing.T) {
	ctx := context.Background()
	db, svc, _ := openParking(t)
	ticket, err := svc.CreateTicket(ctx, "AB 2222 CD", "motor", "Kasir", "pagi")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`CREATE TRIGGER fail_payment BEFORE INSERT ON parking_payments BEGIN SELECT RAISE(ABORT, 'simulated failure'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Checkout(ctx, ticket.ID, 5000, "Kasir", "pagi"); err == nil {
		t.Fatal("expected simulated payment failure")
	}
	active, err := svc.ListActive(ctx)
	if err != nil || len(active) != 1 {
		t.Fatalf("vehicle exit not rolled back: %+v %v", active, err)
	}
	payments, err := svc.ListPayments(ctx)
	if err != nil || len(payments) != 0 {
		t.Fatalf("partial payment persisted: %+v %v", payments, err)
	}
	if _, err := db.Exec(`DROP TRIGGER fail_payment`); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Checkout(ctx, ticket.ID, 5000, "Kasir", "pagi"); err != nil {
		t.Fatal(err)
	}
}

func TestConcurrentPaymentCreatesOneReceipt(t *testing.T) {
	ctx := context.Background()
	_, svc, _ := openParking(t)
	ticket, err := svc.CreateTicket(ctx, "AB 3333 CD", "motor", "Kasir", "pagi")
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := svc.Checkout(ctx, ticket.ID, 5000, "Kasir", "pagi"); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	payments, err := svc.ListPayments(ctx)
	if err != nil || len(payments) != 1 {
		t.Fatalf("duplicate receipts: %+v %v", payments, err)
	}
}

func TestTariffAndPaymentValidation(t *testing.T) {
	ctx := context.Background()
	_, svc, _ := openParking(t)
	for _, amounts := range [][2]int64{{0, 5000}, {2000, -1}, {100000001, 5000}} {
		if err := svc.UpdateTariffs(ctx, amounts[0], amounts[1]); err == nil {
			t.Fatalf("accepted tariff %v", amounts)
		}
	}
	tariffs, err := svc.ListTariffs(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, tariff := range tariffs {
		if (tariff.VehicleType == "motor" && tariff.Amount != 2000) || (tariff.VehicleType == "mobil" && tariff.Amount != 5000) {
			t.Fatal("invalid edit changed tariffs")
		}
	}
	if _, err := svc.CreateTicket(ctx, "AB 4444 CD", "motor", "", "pagi"); err == nil {
		t.Fatal("empty operator accepted")
	}
	if _, err := svc.Checkout(ctx, "missing", 2000, "Kasir", "pagi"); err == nil {
		t.Fatal("missing ticket accepted")
	}
	if _, err := svc.Checkout(ctx, "missing", 1000000001, "Kasir", "pagi"); err == nil {
		t.Fatal("oversized cash accepted")
	}
	if _, err := svc.Checkout(ctx, "missing", 2000, "Kasir", "malam"); err == nil {
		t.Fatal("invalid shift accepted")
	}
}
