CREATE TABLE IF NOT EXISTS vehicles (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, make TEXT NOT NULL, model TEXT NOT NULL,
 year INTEGER, plate TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS vehicles_owner ON vehicles(owner);
CREATE TABLE IF NOT EXISTS readings (
 id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
 date TEXT NOT NULL, km INTEGER NOT NULL CHECK(km>=0), created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS readings_vehicle ON readings(vehicle_id,date,km);
CREATE TABLE IF NOT EXISTS plans (
 id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
 name TEXT NOT NULL, days INTEGER, km INTEGER, last_date TEXT, last_km INTEGER,
 CHECK(days IS NOT NULL OR km IS NOT NULL), CHECK(days IS NULL OR days>0), CHECK(km IS NULL OR km>0)
);
CREATE INDEX IF NOT EXISTS plans_vehicle ON plans(vehicle_id);
CREATE TABLE IF NOT EXISTS services (
 id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
 plan_id TEXT REFERENCES plans(id) ON DELETE SET NULL, name TEXT NOT NULL, date TEXT NOT NULL,
 km INTEGER, cost_cents INTEGER, workshop TEXT, notes TEXT
);
CREATE INDEX IF NOT EXISTS services_vehicle ON services(vehicle_id,date);
CREATE TABLE IF NOT EXISTS checklists (
 id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
 name TEXT NOT NULL, date TEXT NOT NULL, items TEXT NOT NULL, finished_at TEXT
);
CREATE INDEX IF NOT EXISTS checklists_vehicle ON checklists(vehicle_id);
