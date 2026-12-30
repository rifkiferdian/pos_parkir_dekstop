package parking

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

type Service struct{ repo *Repository }

func NewService(repo *Repository) *Service { return &Service{repo: repo} }

func (s *Service) CheckIn(ctx context.Context, plate, vehicleType string) (*Ticket, error) {
	return s.checkIn(ctx, plate, vehicleType, "-", "")
}

func (s *Service) CreateTicket(ctx context.Context, plate, vehicleType, cashier, shift string) (*Ticket, error) {
	if err := validateOperator(cashier, shift); err != nil {
		return nil, err
	}
	return s.checkIn(ctx, plate, vehicleType, strings.TrimSpace(cashier), shift)
}

func (s *Service) checkIn(ctx context.Context, plate, vehicleType, cashier, shift string) (*Ticket, error) {
	plate = strings.ToUpper(strings.Join(strings.Fields(plate), " "))
	if len(plate) < 3 || len(plate) > 16 {
		return nil, fmt.Errorf("nomor polisi harus 3–16 karakter")
	}
	if vehicleType != "motor" && vehicleType != "mobil" {
		return nil, fmt.Errorf("jenis kendaraan tidak valid")
	}
	var id [16]byte
	if _, err := rand.Read(id[:]); err != nil {
		return nil, err
	}
	t := &Ticket{ID: hex.EncodeToString(id[:]), Plate: plate, VehicleType: vehicleType, EnteredAt: time.Now().UTC().Format(time.RFC3339Nano), EntryCashier: cashier, EntryShift: shift}
	if err := s.repo.Create(ctx, t); err != nil {
		return nil, fmt.Errorf("gagal menyimpan tiket; periksa apakah kendaraan sudah masuk: %w", err)
	}
	return t, nil
}

func (s *Service) ListActive(ctx context.Context) ([]Ticket, error) { return s.repo.ListActive(ctx) }

func validateOperator(cashier, shift string) error {
	if strings.TrimSpace(cashier) == "" || utf8.RuneCountInString(cashier) > 40 {
		return fmt.Errorf("nama kasir harus 1–40 karakter")
	}
	if shift != "pagi" && shift != "siang" {
		return fmt.Errorf("shift tidak valid")
	}
	return nil
}

func (s *Service) ListTariffs(ctx context.Context) ([]Tariff, error) { return s.repo.ListTariffs(ctx) }
func (s *Service) UpdateTariffs(ctx context.Context, motor, mobil int64) error {
	if motor <= 0 || mobil <= 0 || motor > 100000000 || mobil > 100000000 {
		return fmt.Errorf("tarif harus Rp1 sampai Rp100.000.000")
	}
	return s.repo.UpdateTariffs(ctx, motor, mobil)
}
func (s *Service) Checkout(ctx context.Context, id string, tendered int64, cashier, shift string) (*Payment, error) {
	if err := validateOperator(cashier, shift); err != nil {
		return nil, err
	}
	if tendered < 0 || tendered > 1000000000 {
		return nil, fmt.Errorf("uang diterima tidak valid (maksimum Rp1.000.000.000)")
	}
	if id == "" {
		return nil, fmt.Errorf("pilih tiket yang akan dibayar")
	}
	return s.repo.Checkout(ctx, id, tendered, strings.TrimSpace(cashier), shift)
}
func (s *Service) ListPayments(ctx context.Context) ([]Payment, error) {
	return s.repo.ListPayments(ctx)
}
