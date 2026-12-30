package parking

import (
	"context"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// PayEntry creates an entry ticket and payment atomically. ID is an idempotency
// key supplied by the terminal and must be reused when retrying the same sale.
func (s *Service) PayEntry(ctx context.Context, id, plate, vehicleType string, expectedRate, tendered int64, cashier, shift string) (*Payment, error) {
	return s.PayEntryWithMethod(ctx, id, plate, vehicleType, expectedRate, tendered, cashier, shift, "cash", "")
}

// Noncash records the cashier's manual confirmation, without a gateway claim.
func (s *Service) PayEntryWithMethod(ctx context.Context, id, plate, vehicleType string, expectedRate, tendered int64, cashier, shift, method, reference string) (*Payment, error) {
	if err := validateOperator(cashier, shift); err != nil {
		return nil, err
	}
	if len(id) != 32 {
		return nil, fmt.Errorf("INVALID_SALE: nomor transaksi tidak valid")
	}
	if _, err := hex.DecodeString(id); err != nil {
		return nil, fmt.Errorf("INVALID_SALE: nomor transaksi tidak valid")
	}
	plate = strings.ToUpper(strings.Join(strings.Fields(plate), " "))
	if plate != "" && (len(plate) < 3 || len(plate) > 16) {
		return nil, fmt.Errorf("INVALID_SALE: nomor polisi harus 3–16 karakter atau dikosongkan")
	}
	if vehicleType != "motor" && vehicleType != "mobil" {
		return nil, fmt.Errorf("INVALID_SALE: jenis kendaraan tidak valid")
	}
	if expectedRate <= 0 || expectedRate > 100000000 || tendered < expectedRate || tendered > 1000000000 {
		return nil, fmt.Errorf("INVALID_SALE: uang diterima tidak valid atau belum cukup")
	}
	reference = strings.TrimSpace(reference)
	switch method {
	case "cash":
		if reference != "" {
			return nil, fmt.Errorf("INVALID_SALE: pembayaran tunai tidak memakai nomor referensi")
		}
	case "noncash":
		if reference == "" || utf8.RuneCountInString(reference) > 80 || strings.IndexFunc(reference, unicode.IsControl) >= 0 {
			return nil, fmt.Errorf("INVALID_SALE: nomor referensi wajib diisi, maksimal 80 karakter tanpa karakter kontrol")
		}
		if tendered != expectedRate {
			return nil, fmt.Errorf("INVALID_SALE: nilai non tunai harus sama dengan total bayar")
		}
	default:
		return nil, fmt.Errorf("INVALID_SALE: metode pembayaran tidak valid")
	}
	return s.repo.PayEntry(ctx, id, plate, vehicleType, expectedRate, tendered, strings.TrimSpace(cashier), shift, method, reference)
}

func (r *Repository) PayEntry(ctx context.Context, id, plate, vehicleType string, expectedRate, tendered int64, cashier, shift, method, reference string) (*Payment, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var previous Payment
	err = tx.QueryRowContext(ctx, paymentQuery+"WHERE t.id = ?", id).Scan(paymentDest(&previous)...)
	if err == nil {
		if previous.Ticket.Plate != plate || previous.Ticket.VehicleType != vehicleType || previous.Total != expectedRate || previous.Tendered != tendered || previous.Cashier != cashier || previous.Shift != shift || previous.Method != method || previous.Reference != reference {
			return nil, fmt.Errorf("CONFLICT_SALE: nomor transaksi sudah dipakai untuk pembayaran lain")
		}
		return &previous, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	var rate int64
	if err := tx.QueryRowContext(ctx, "SELECT amount FROM parking_tariffs WHERE vehicle_type = ?", vehicleType).Scan(&rate); err != nil {
		return nil, err
	}
	if rate != expectedRate {
		return nil, fmt.Errorf("TARIFF_CHANGED: tarif berubah, periksa total terbaru sebelum membayar")
	}
	if method == "noncash" {
		var count int
		if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM parking_payments WHERE method = 'noncash' AND reference = ? COLLATE NOCASE", reference).Scan(&count); err != nil {
			return nil, err
		}
		if count != 0 {
			return nil, fmt.Errorf("INVALID_SALE: nomor referensi sudah digunakan pada transaksi lain")
		}
	}
	if plate != "" {
		var count int
		if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM parking_tickets WHERE plate = ? AND exited_at IS NULL", plate).Scan(&count); err != nil {
			return nil, err
		}
		if count != 0 {
			return nil, fmt.Errorf("INVALID_SALE: kendaraan dengan nomor polisi ini masih parkir")
		}
	}
	paidAt := time.Now().UTC().Format(time.RFC3339Nano)
	t := Ticket{ID: id, Plate: plate, VehicleType: vehicleType, EnteredAt: paidAt, RateAmount: rate, EntryCashier: cashier, EntryShift: shift}
	if _, err := tx.ExecContext(ctx, "INSERT INTO parking_tickets(id, plate, vehicle_type, entered_at) VALUES (?, ?, ?, ?)", id, plate, vehicleType, paidAt); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO parking_ticket_details(ticket_id, rate_amount, entry_cashier, entry_shift) VALUES (?, ?, ?, ?)", id, rate, cashier, shift); err != nil {
		return nil, err
	}
	p := &Payment{Ticket: t, Total: rate, Tendered: tendered, Change: tendered - rate, PaidAt: paidAt, Cashier: cashier, Shift: shift, Method: method, Reference: reference}
	if _, err := tx.ExecContext(ctx, `INSERT INTO parking_payments(ticket_id, total, tendered, change_amount, paid_at, cashier, shift, method, reference) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, rate, tendered, p.Change, paidAt, cashier, shift, method, reference); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return p, nil
}
