CREATE TABLE parking_tariffs (
    vehicle_type TEXT PRIMARY KEY CHECK(vehicle_type IN ('motor', 'mobil')),
    amount INTEGER NOT NULL CHECK(amount > 0 AND amount <= 100000000)
);
INSERT INTO parking_tariffs VALUES ('motor', 2000), ('mobil', 5000);

CREATE TABLE parking_ticket_details (
    ticket_id TEXT PRIMARY KEY REFERENCES parking_tickets(id),
    rate_amount INTEGER NOT NULL CHECK(rate_amount > 0),
    entry_cashier TEXT NOT NULL,
    entry_shift TEXT NOT NULL
);
-- Existing starter tickets receive the initial flat tariff once during migration.
INSERT INTO parking_ticket_details(ticket_id, rate_amount, entry_cashier, entry_shift)
SELECT t.id, r.amount, '-', '' FROM parking_tickets t
JOIN parking_tariffs r ON r.vehicle_type = t.vehicle_type;

CREATE TABLE parking_payments (
    ticket_id TEXT PRIMARY KEY REFERENCES parking_tickets(id),
    total INTEGER NOT NULL CHECK(total > 0),
    tendered INTEGER NOT NULL CHECK(tendered >= total AND tendered <= 1000000000),
    change_amount INTEGER NOT NULL CHECK(change_amount = tendered - total),
    paid_at TEXT NOT NULL,
    cashier TEXT NOT NULL,
    shift TEXT NOT NULL CHECK(shift IN ('pagi', 'siang')),
    method TEXT NOT NULL CHECK(method = 'cash')
);
CREATE INDEX idx_payments_paid_at ON parking_payments(paid_at);
