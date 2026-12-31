-- Separate images keep bootstrap small and avoid touching existing vehicle rows.
CREATE TABLE IF NOT EXISTS vehicle_photos (
 vehicle_id TEXT PRIMARY KEY REFERENCES vehicles(id) ON DELETE CASCADE,
 jpeg_base64 TEXT NOT NULL,
 revision TEXT NOT NULL
);
