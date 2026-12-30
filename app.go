package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"sync"
	"time"

	"parkingpos/internal/infrastructure/database"
	"parkingpos/internal/modules/parking"
	"parkingpos/internal/platform/config"
	"parkingpos/internal/platform/worker"
)

// App is the desktop bridge. Business rules belong in internal/modules.
type App struct {
	ctx        context.Context
	cancel     context.CancelFunc
	wg         sync.WaitGroup
	db         *sql.DB
	parking    *parking.Service
	startupErr error
}

func NewApp() *App { return &App{} }

func (a *App) startup(ctx context.Context) {
	a.ctx, a.cancel = context.WithCancel(ctx)
	cfg, err := config.Load()
	if err != nil {
		a.startupErr = err
		return
	}
	a.db, err = database.Open(a.ctx, cfg.DatabasePath)
	if err != nil {
		a.startupErr = err
		return
	}
	a.parking = parking.NewService(parking.NewRepository(a.db))
	a.wg.Add(1)
	go func() {
		defer a.wg.Done()
		worker.Run(a.ctx, time.Minute, func(ctx context.Context) {
			if err := a.db.PingContext(ctx); err != nil && ctx.Err() == nil {
				log.Printf("database health: %v", err)
			}
		})
	}()
}

func (a *App) shutdown(context.Context) {
	if a.cancel != nil {
		a.cancel()
	}
	a.wg.Wait()
	if a.db != nil {
		_ = a.db.Close()
	}
}

func (a *App) ready() error {
	if a.startupErr != nil {
		return fmt.Errorf("inisialisasi aplikasi gagal: %w", a.startupErr)
	}
	if a.parking == nil {
		return fmt.Errorf("aplikasi belum siap")
	}
	return nil
}

func (a *App) ListActiveTickets() ([]parking.Ticket, error) {
	if err := a.ready(); err != nil {
		return nil, err
	}
	return a.parking.ListActive(a.ctx)
}

func (a *App) CheckIn(plate string, vehicleType string) (*parking.Ticket, error) {
	if err := a.ready(); err != nil {
		return nil, err
	}
	return a.parking.CheckIn(a.ctx, plate, vehicleType)
}

func (a *App) CreateTicket(plate, vehicleType, cashier, shift string) (*parking.Ticket, error) {
	if err := a.ready(); err != nil {
		return nil, err
	}
	return a.parking.CreateTicket(a.ctx, plate, vehicleType, cashier, shift)
}

func (a *App) ListTariffs() ([]parking.Tariff, error) {
	if err := a.ready(); err != nil {
		return nil, err
	}
	return a.parking.ListTariffs(a.ctx)
}

func (a *App) UpdateTariffs(motor, mobil int64) error {
	if err := a.ready(); err != nil {
		return err
	}
	return a.parking.UpdateTariffs(a.ctx, motor, mobil)
}

func (a *App) Checkout(id string, tendered int64, cashier, shift string) (*parking.Payment, error) {
	if err := a.ready(); err != nil {
		return nil, err
	}
	return a.parking.Checkout(a.ctx, id, tendered, cashier, shift)
}

func (a *App) ListPayments() ([]parking.Payment, error) {
	if err := a.ready(); err != nil {
		return nil, err
	}
	return a.parking.ListPayments(a.ctx)
}

func (a *App) PayEntry(id, plate, vehicleType string, expectedRate, tendered int64, cashier, shift string) (*parking.Payment, error) {
	if err := a.ready(); err != nil {
		return nil, err
	}
	return a.parking.PayEntry(a.ctx, id, plate, vehicleType, expectedRate, tendered, cashier, shift)
}

func (a *App) PayEntryWithMethod(id, plate, vehicleType string, expectedRate, tendered int64, cashier, shift, method, reference string) (*parking.Payment, error) {
	if err := a.ready(); err != nil {
		return nil, err
	}
	return a.parking.PayEntryWithMethod(a.ctx, id, plate, vehicleType, expectedRate, tendered, cashier, shift, method, reference)
}
