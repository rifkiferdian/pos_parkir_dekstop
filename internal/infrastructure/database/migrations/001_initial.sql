CREATE TABLE IF NOT EXISTS parking_tickets (
    id TEXT PRIMARY KEY,
    plate TEXT NOT NULL,
    vehicle_type TEXT NOT NULL CHECK(vehicle_type IN ('motor', 'mobil')),
    entered_at TEXT NOT NULL,
    exited_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_active_plate
ON parking_tickets(plate) WHERE exited_at IS NULL;
