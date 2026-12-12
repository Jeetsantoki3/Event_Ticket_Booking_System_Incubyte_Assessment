
import Database from 'better-sqlite3';

/**
 * Initializes the SQLite database.
 *
 * @param db - An existing SQLite database connection.
 * @returns The initialized database connection.
 */
export function initializeDatabase(
  db: Database.Database
): Database.Database {

  // Enable foreign key enforcement for this connection.
  db.pragma('foreign_keys = ON');

  // Create all required tables and their constraints.
  db.exec(`
    -- Stores registered users and their account roles.
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(trim(name)) > 0),
      email TEXT NOT NULL COLLATE NOCASE UNIQUE
        CHECK (length(trim(email)) > 0),
      password_hash TEXT NOT NULL
        CHECK (length(trim(password_hash)) > 0),
      role TEXT NOT NULL DEFAULT 'user'
        CHECK (role IN ('user', 'admin')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Stores events created by administrators.
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_code TEXT NOT NULL UNIQUE
        CHECK (length(trim(event_code)) > 0),
      name TEXT NOT NULL CHECK (length(trim(name)) > 0),
      venue TEXT NOT NULL CHECK (length(trim(venue)) > 0),
      category TEXT NOT NULL CHECK (length(trim(category)) > 0),
      starts_at TEXT NOT NULL CHECK (length(trim(starts_at)) > 0),
      ticket_price REAL NOT NULL CHECK (ticket_price > 0),
      seats_available INTEGER NOT NULL
        CHECK (seats_available >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Stores ticket bookings linked to users and events.
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      event_id INTEGER NOT NULL,
      tickets INTEGER NOT NULL CHECK (tickets > 0),
      total_price REAL NOT NULL CHECK (total_price > 0),
      booked_at TEXT NOT NULL DEFAULT (datetime('now')),
      status TEXT NOT NULL DEFAULT 'confirmed'
        CHECK (status IN ('confirmed', 'cancelled')),

      -- Prevent deleting users or events with existing bookings.
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT
    );
  `);

  // Return the initialized connection for application use.
  return db;
}
