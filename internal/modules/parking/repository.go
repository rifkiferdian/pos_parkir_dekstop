package parking

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

type Repository struct{ db *sql.DB }

func NewRepository(db *sql.DB) *Repository { return &Repository{db: db} }

func (r *Repository) Create(ctx context.Context, t *Ticket) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := tx.QueryRowContext(ctx, "SELECT amount FROM parking_tariffs WHERE vehicle_type = ?", t.VehicleType).Scan(&t.RateAmount); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO parking_tickets (id, plate, vehicle_type, entered_at) VALUES (?, ?, ?, ?)", t.ID, t.Plate, t.VehicleType, t.EnteredAt); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO parking_ticket_details(ticket_id, rate_amount, entry_cashier, entry_shift) VALUES (?, ?, ?, ?)", t.ID, t.RateAmount, t.EntryCashier, t.EntryShift); err != nil {
		return err
	}
	return tx.Commit()
}

const ticketColumns = `t.id, t.plate, t.vehicle_type, t.entered_at, COALESCE(t.exited_at, ''), d.rate_amount, d.entry_cashier, d.entry_shift`
const ticketJoin = ` FROM parking_tickets t JOIN parking_ticket_details d ON d.ticket_id = t.id `

func ticketDest(t *Ticket) []interface{} {
	return []interface{}{&t.ID, &t.Plate, &t.VehicleType, &t.EnteredAt, &t.ExitedAt, &t.RateAmount, &t.EntryCashier, &t.EntryShift}
}

func (r *Repository) ListActive(ctx context.Context) ([]Ticket, error) {
	rows, err := r.db.QueryContext(ctx, "SELECT "+ticketColumns+ticketJoin+"WHERE t.exited_at IS NULL ORDER BY t.entered_at DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	tickets := make([]Ticket, 0)
	for rows.Next() {
		var t Ticket
		if err := rows.Scan(ticketDest(&t)...); err != nil {
			return nil, err
		}
		tickets = append(tickets, t)
	}
	return tickets, rows.Err()
}

func (r *Repository) ListTariffs(ctx context.Context) ([]Tariff, error) {
	rows, err := r.db.QueryContext(ctx, "SELECT vehicle_type, amount FROM parking_tariffs ORDER BY vehicle_type")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]Tariff, 0, 2)
	for rows.Next() {
		var t Tariff
		if err := rows.Scan(&t.VehicleType, &t.Amount); err != nil {
			return nil, err
		}
		items = append(items, t)
	}
	return items, rows.Err()
}

func (r *Repository) UpdateTariffs(ctx context.Context, motor, mobil int64) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, t := range []Tariff{{VehicleType: "motor", Amount: motor}, {VehicleType: "mobil", Amount: mobil}} {
		if _, err := tx.ExecContext(ctx, "UPDATE parking_tariffs SET amount = ? WHERE vehicle_type = ?", t.Amount, t.VehicleType); err != nil {
			return err
		}
	}
	return tx.Commit()
}

const paymentQuery = "SELECT " + ticketColumns + `, p.total, p.tendered, p.change_amount, p.paid_at, p.cashier, p.shift, p.method, p.reference` + ticketJoin + `JOIN parking_payments p ON p.ticket_id = t.id `

func paymentDest(p *Payment) []interface{} {
	return append(ticketDest(&p.Ticket), &p.Total, &p.Tendered, &p.Change, &p.PaidAt, &p.Cashier, &p.Shift, &p.Method, &p.Reference)
}

func (r *Repository) ListPayments(ctx context.Context) ([]Payment, error) {
	rows, err := r.db.QueryContext(ctx, paymentQuery+"ORDER BY p.paid_at DESC LIMIT 100")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]Payment, 0)
	for rows.Next() {
		var p Payment
		if err := rows.Scan(paymentDest(&p)...); err != nil {
			return nil, err
		}
		items = append(items, p)
	}
	return items, rows.Err()
}

// Checkout atomically records payment and releases the active plate.
// Retrying a successful request returns the original immutable receipt.
func (r *Repository) Checkout(ctx context.Context, id string, tendered int64, cashier, shift string) (*Payment, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var existing Payment
	err = tx.QueryRowContext(ctx, paymentQuery+"WHERE t.id = ?", id).Scan(paymentDest(&existing)...)
	if err == nil {
		if existing.Tendered != tendered {
			return nil, fmt.Errorf("tiket sudah dibayar dengan nominal berbeda")
		}
		return &existing, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	var t Ticket
	if err := tx.QueryRowContext(ctx, "SELECT "+ticketColumns+ticketJoin+"WHERE t.id = ?", id).Scan(ticketDest(&t)...); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, fmt.Errorf("tiket tidak ditemukan")
		}
		return nil, err
	}
	if t.ExitedAt != "" {
		return nil, fmt.Errorf("kendaraan sudah keluar")
	}
	if tendered < t.RateAmount {
		return nil, fmt.Errorf("uang diterima kurang dari tarif parkir")
	}
	paidAt := time.Now().UTC().Format(time.RFC3339Nano)
	result, err := tx.ExecContext(ctx, "UPDATE parking_tickets SET exited_at = ? WHERE id = ? AND exited_at IS NULL", paidAt, id)
	if err != nil {
		return nil, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if count != 1 {
		return nil, fmt.Errorf("kendaraan sudah diproses keluar")
	}
	p := &Payment{Ticket: t, Total: t.RateAmount, Tendered: tendered, Change: tendered - t.RateAmount, PaidAt: paidAt, Cashier: cashier, Shift: shift, Method: "cash"}
	p.Ticket.ExitedAt = paidAt
	if _, err := tx.ExecContext(ctx, `INSERT INTO parking_payments(ticket_id, total, tendered, change_amount, paid_at, cashier, shift, method) VALUES (?, ?, ?, ?, ?, ?, ?, 'cash')`, id, p.Total, tendered, p.Change, paidAt, cashier, shift); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return p, nil
}
