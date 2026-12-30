CREATE TABLE parking_payments_v4 (
    ticket_id TEXT PRIMARY KEY REFERENCES parking_tickets(id),
    total INTEGER NOT NULL CHECK(total > 0),
    tendered INTEGER NOT NULL CHECK(tendered >= total AND tendered <= 1000000000),
    change_amount INTEGER NOT NULL CHECK(change_amount = tendered - total),
    paid_at TEXT NOT NULL,
    cashier TEXT NOT NULL,
    shift TEXT NOT NULL CHECK(shift IN ('pagi', 'siang')),
    method TEXT NOT NULL CHECK(method IN ('cash', 'noncash')),
    reference TEXT NOT NULL DEFAULT '',
    CHECK ((method = 'cash' AND reference = '') OR
           (method = 'noncash' AND length(trim(reference)) BETWEEN 1 AND 80 AND tendered = total AND change_amount = 0))
);
INSERT INTO parking_payments_v4(ticket_id, total, tendered, change_amount, paid_at, cashier, shift, method)
SELECT ticket_id, total, tendered, change_amount, paid_at, cashier, shift, method FROM parking_payments;
DROP TABLE parking_payments;
ALTER TABLE parking_payments_v4 RENAME TO parking_payments;
CREATE INDEX idx_payments_paid_at ON parking_payments(paid_at);
CREATE UNIQUE INDEX idx_noncash_reference ON parking_payments(reference COLLATE NOCASE) WHERE method = 'noncash';
