package database_test

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"testing"

	"parkingpos/internal/infrastructure/database"
)

func TestUpgradeExistingStarterDatabasePreservesTickets(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`CREATE TABLE parking_tickets(id TEXT PRIMARY KEY, plate TEXT NOT NULL, vehicle_type TEXT NOT NULL, entered_at TEXT NOT NULL, exited_at TEXT);
	INSERT INTO parking_tickets VALUES ('legacy', 'AB 1234 CD', 'mobil', '2026-01-01T00:00:00Z', NULL);`)
	if err != nil {
		t.Fatal(err)
	}
	db.Close()
	for i := 0; i < 2; i++ {
		db, err = database.Open(context.Background(), path)
		if err != nil {
			t.Fatal(err)
		}
		var plate string
		var amount int64
		if err := db.QueryRow(`SELECT t.plate, d.rate_amount FROM parking_tickets t JOIN parking_ticket_details d ON d.ticket_id = t.id WHERE t.id = 'legacy'`).Scan(&plate, &amount); err != nil {
			t.Fatal(err)
		}
		if plate != "AB 1234 CD" || amount != 5000 {
			t.Fatalf("legacy ticket changed: %s %d", plate, amount)
		}
		if _, err := db.Exec(`UPDATE parking_tariffs SET amount = 9000 WHERE vehicle_type = 'mobil'`); err != nil {
			t.Fatal(err)
		}
		db.Close()
	}
}

func TestUpgradeCashPaymentsPreservesAmounts(t *testing.T) {
	path := filepath.Join(t.TempDir(), "cash-v3.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec("CREATE TABLE schema_migrations(name TEXT PRIMARY KEY)"); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"001_initial.sql", "002_payments.sql", "003_entry_payments.sql"} {
		schema, err := os.ReadFile(filepath.Join("migrations", name))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(string(schema)); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec("INSERT INTO schema_migrations(name) VALUES (?)", name); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(`INSERT INTO parking_tickets VALUES ('old-cash', '', 'motor', '2026-01-01T00:00:00Z', NULL);
	INSERT INTO parking_ticket_details VALUES ('old-cash', 2000, 'Kasir', 'pagi');
	INSERT INTO parking_payments VALUES ('old-cash', 2000, 5000, 3000, '2026-01-01T00:00:00Z', 'Kasir', 'pagi', 'cash');`); err != nil {
		t.Fatal(err)
	}
	db.Close()
	for i := 0; i < 2; i++ {
		db, err = database.Open(context.Background(), path)
		if err != nil {
			t.Fatal(err)
		}
		var total, tendered, change int64
		var method, reference string
		if err := db.QueryRow("SELECT total, tendered, change_amount, method, reference FROM parking_payments WHERE ticket_id = 'old-cash'").Scan(&total, &tendered, &change, &method, &reference); err != nil {
			t.Fatal(err)
		}
		if total != 2000 || tendered != 5000 || change != 3000 || method != "cash" || reference != "" {
			t.Fatal("cash receipt changed during migration")
		}
		db.Close()
	}
}
