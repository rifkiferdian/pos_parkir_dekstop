-- Quick entry can issue a paid ticket without recording a plate.
DROP INDEX idx_active_plate;
CREATE UNIQUE INDEX idx_active_plate ON parking_tickets(plate)
WHERE exited_at IS NULL AND plate <> '';
