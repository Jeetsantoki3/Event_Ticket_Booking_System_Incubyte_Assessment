import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

type DatabaseSchemaModule = {
  initializeDatabase: (db: Database.Database) => Database.Database;
};

const DATABASE_MODULE_PATH = '../src/config/database';

async function loadDatabaseInitializer(): Promise<DatabaseSchemaModule['initializeDatabase']> {
  const mod = (await import(DATABASE_MODULE_PATH)) as Partial<DatabaseSchemaModule>;
  if (typeof mod.initializeDatabase !== 'function') {
    throw new Error('initializeDatabase is not exported from src/config/database');
  }
  return mod.initializeDatabase;
}

describe('SQLite Database Schema', () => {
  let db: Database.Database;

  beforeEach(async () => {
    db = new Database(':memory:');
    const initializeDatabase = await loadDatabaseInitializer();
    initializeDatabase(db);
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  function insertSampleUser(overrides: Partial<{ name: string; email: string; password_hash: string; role: string }> = {}) {
    const user = {
      name: overrides.name ?? 'Alice Johnson',
      email: overrides.email ?? 'alice@example.com',
      password_hash: overrides.password_hash ?? '$2b$10$hashedpasswordplaceholder',
      role: overrides.role ?? 'user',
    };

    return db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(user.name, user.email, user.password_hash, user.role);
  }

  function insertSampleEvent(
    overrides: Partial<{
      event_code: string;
      name: string;
      venue: string;
      category: string;
      starts_at: string;
      ticket_price: number;
      seats_available: number;
    }> = {}
  ) {
    const event = {
      event_code: overrides.event_code ?? 'EVT-2026-001',
      name: overrides.name ?? 'TypeScript Conf 2026',
      venue: overrides.venue ?? 'Grand Hall',
      category: overrides.category ?? 'Conference',
      starts_at: overrides.starts_at ?? '2026-12-20T18:00:00.000Z',
      ticket_price: overrides.ticket_price ?? 49.99,
      seats_available: overrides.seats_available ?? 100,
    };

    return db
      .prepare(
        `INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        event.event_code,
        event.name,
        event.venue,
        event.category,
        event.starts_at,
        event.ticket_price,
        event.seats_available
      );
  }

  describe('Table creation and connection setup', () => {
    it('creates users, events, and bookings tables', () => {
      const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .all() as Array<{ name: string }>;

      const tableNames = tables.map((t) => t.name);
      expect(tableNames).toEqual(expect.arrayContaining(['users', 'events', 'bookings']));
    });

    it('enables foreign key enforcement on the SQLite connection', () => {
      const foreignKeysEnabled = db.pragma('foreign_keys', { simple: true });
      expect(foreignKeysEnabled).toBe(1);
    });

    it('defines all required columns for users, events, and bookings', () => {
      const getColumns = (table: string) =>
        (db.pragma(`table_info(${table})`) as Array<{ name: string }>).map((c) => c.name);

      expect(getColumns('users')).toEqual([
        'id',
        'name',
        'email',
        'password_hash',
        'role',
        'created_at',
      ]);

      expect(getColumns('events')).toEqual([
        'id',
        'event_code',
        'name',
        'venue',
        'category',
        'starts_at',
        'ticket_price',
        'seats_available',
        'created_at',
        'updated_at',
      ]);

      expect(getColumns('bookings')).toEqual([
        'id',
        'user_id',
        'event_id',
        'tickets',
        'total_price',
        'booked_at',
        'status',
      ]);
    });
  });

  describe('USERS table constraints', () => {
    it('inserts a valid user with default role "user" and created_at timestamp', () => {
      const result = db
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Alice Johnson', 'alice@example.com', '$2b$10$hashvalue');

      const created = db
        .prepare('SELECT id, name, email, password_hash, role, created_at FROM users WHERE id = ?')
        .get(result.lastInsertRowid) as {
        id: number;
        name: string;
        email: string;
        password_hash: string;
        role: string;
        created_at: string;
      };

      expect(created.id).toBeTypeOf('number');
      expect(created.name).toBe('Alice Johnson');
      expect(created.email).toBe('alice@example.com');
      expect(created.role).toBe('user');
      expect(created.created_at).toBeTruthy();
    });

    it('allows role "admin"', () => {
      const result = insertSampleUser({ email: 'admin@example.com', role: 'admin' });
      const created = db.prepare('SELECT role FROM users WHERE id = ?').get(result.lastInsertRowid) as { role: string };
      expect(created.role).toBe('admin');
    });

    it('rejects invalid user roles', () => {
      expect(() => insertSampleUser({ email: 'badrole@example.com', role: 'superadmin' })).toThrow();
    });

    it('enforces unique email addresses including case-insensitive duplicates', () => {
      insertSampleUser({ email: 'unique@example.com' });
      expect(() => insertSampleUser({ email: 'unique@example.com' })).toThrow();
      expect(() => insertSampleUser({ email: 'UNIQUE@example.com' })).toThrow();
    });

    it('rejects missing or blank required user fields', () => {
      expect(() =>
        db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run(null, 'a@b.com', 'hash')
      ).toThrow();
      expect(() =>
        db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run('   ', 'a@b.com', 'hash')
      ).toThrow();
      expect(() =>
        db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run('Alice', null, 'hash')
      ).toThrow();
      expect(() =>
        db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run('Alice', 'a@b.com', null)
      ).toThrow();
    });
  });

  describe('EVENTS table constraints', () => {
    it('inserts a valid event with generated created_at and updated_at timestamps', () => {
      const result = insertSampleEvent();
      const created = db
        .prepare('SELECT * FROM events WHERE id = ?')
        .get(result.lastInsertRowid) as Record<string, unknown>;

      expect(created.id).toBeTypeOf('number');
      expect(created.event_code).toBe('EVT-2026-001');
      expect(created.ticket_price).toBe(49.99);
      expect(created.seats_available).toBe(100);
      expect(created.created_at).toBeTruthy();
      expect(created.updated_at).toBeTruthy();
    });

    it('enforces unique event_code values', () => {
      insertSampleEvent({ event_code: 'EVT-DUP-001' });
      expect(() => insertSampleEvent({ event_code: 'EVT-DUP-001' })).toThrow();
    });

    it('allows zero seats_available for sold-out events', () => {
      const result = insertSampleEvent({ event_code: 'EVT-SOLDOUT', seats_available: 0 });
      const created = db
        .prepare('SELECT seats_available FROM events WHERE id = ?')
        .get(result.lastInsertRowid) as { seats_available: number };

      expect(created.seats_available).toBe(0);
    });

    it('rejects non-positive ticket_price values', () => {
      expect(() => insertSampleEvent({ event_code: 'EVT-ZERO-PRICE', ticket_price: 0 })).toThrow();
      expect(() => insertSampleEvent({ event_code: 'EVT-NEG-PRICE', ticket_price: -10 })).toThrow();
    });

    it('rejects negative seats_available values', () => {
      expect(() => insertSampleEvent({ event_code: 'EVT-NEG-SEATS', seats_available: -1 })).toThrow();
    });

    it('rejects missing or blank required event fields', () => {
      expect(() =>
        db
          .prepare(
            `INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(null, 'Name', 'Venue', 'Cat', '2026-12-20T18:00:00Z', 10, 5)
      ).toThrow();

      expect(() =>
        db
          .prepare(
            `INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run('EVT-BLANK-NAME', '  ', 'Venue', 'Cat', '2026-12-20T18:00:00Z', 10, 5)
      ).toThrow();

      expect(() =>
        db
          .prepare(
            `INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run('EVT-NO-VENUE', 'Name', null, 'Cat', '2026-12-20T18:00:00Z', 10, 5)
      ).toThrow();
    });
  });

  describe('BOOKINGS table constraints and foreign keys', () => {
    it('inserts a valid booking with default status "confirmed" and booked_at timestamp', () => {
      const userId = insertSampleUser().lastInsertRowid;
      const eventId = insertSampleEvent().lastInsertRowid;

      const result = db
        .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)')
        .run(userId, eventId, 2, 99.98);

      const booking = db
        .prepare('SELECT * FROM bookings WHERE id = ?')
        .get(result.lastInsertRowid) as Record<string, unknown>;

      expect(booking.user_id).toBe(Number(userId));
      expect(booking.event_id).toBe(Number(eventId));
      expect(booking.tickets).toBe(2);
      expect(booking.total_price).toBe(99.98);
      expect(booking.status).toBe('confirmed');
      expect(booking.booked_at).toBeTruthy();
    });

    it('allows status "cancelled"', () => {
      const userId = insertSampleUser().lastInsertRowid;
      const eventId = insertSampleEvent().lastInsertRowid;

      const result = db
        .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price, status) VALUES (?, ?, ?, ?, ?)')
        .run(userId, eventId, 1, 49.99, 'cancelled');

      const booking = db
        .prepare('SELECT status FROM bookings WHERE id = ?')
        .get(result.lastInsertRowid) as { status: string };

      expect(booking.status).toBe('cancelled');
    });

    it('rejects invalid booking status values', () => {
      const userId = insertSampleUser().lastInsertRowid;
      const eventId = insertSampleEvent().lastInsertRowid;

      expect(() =>
        db
          .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price, status) VALUES (?, ?, ?, ?, ?)')
          .run(userId, eventId, 1, 49.99, 'pending')
      ).toThrow();
    });

    it('rejects non-positive ticket counts', () => {
      const userId = insertSampleUser().lastInsertRowid;
      const eventId = insertSampleEvent().lastInsertRowid;

      expect(() =>
        db
          .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)')
          .run(userId, eventId, 0, 49.99)
      ).toThrow();

      expect(() =>
        db
          .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)')
          .run(userId, eventId, -2, 49.99)
      ).toThrow();
    });

    it('rejects non-positive total_price values', () => {
      const userId = insertSampleUser().lastInsertRowid;
      const eventId = insertSampleEvent().lastInsertRowid;

      expect(() =>
        db
          .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)')
          .run(userId, eventId, 1, 0)
      ).toThrow();

      expect(() =>
        db
          .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)')
          .run(userId, eventId, 1, -15)
      ).toThrow();
    });

    it('rejects booking with non-existent user_id', () => {
      const eventId = insertSampleEvent().lastInsertRowid;

      expect(() =>
        db
          .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)')
          .run(99999, eventId, 1, 49.99)
      ).toThrow();
    });

    it('rejects booking with non-existent event_id', () => {
      const userId = insertSampleUser().lastInsertRowid;

      expect(() =>
        db
          .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)')
          .run(userId, 99999, 1, 49.99)
      ).toThrow();
    });

    it('prevents deleting a user or event referenced by existing bookings', () => {
      const userId = insertSampleUser().lastInsertRowid;
      const eventId = insertSampleEvent().lastInsertRowid;

      db.prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)').run(
        userId,
        eventId,
        1,
        49.99
      );

      expect(() => db.prepare('DELETE FROM users WHERE id = ?').run(userId)).toThrow();
      expect(() => db.prepare('DELETE FROM events WHERE id = ?').run(eventId)).toThrow();
    });
  });
});
