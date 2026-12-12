
import Database from 'better-sqlite3';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { createApp } from '../src/app';
import { initializeDatabase } from '../src/config/database';

const TEST_JWT_SECRET = 'test-secret-for-events';

describe('Event Management API', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let userToken: string;

  // A future date keeps event tests independent of the current date.
  const futureDate = '2030-06-15T18:00:00.000Z';

  // Creates a valid event payload for reuse in tests.
  const validEvent = {
    eventCode: 'EVT-001',
    name: 'Tech Conference 2030',
    venue: 'Ahmedabad Convention Centre',
    category: 'Technology',
    startsAt: futureDate,
    ticketPrice: 499,
    seatsAvailable: 100,
  };

  // Helper for creating an event through the API.
  async function createTestEvent(overrides = {}) {
    return request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validEvent, ...overrides });
  }

  beforeEach(() => {
    db = new Database(':memory:');
    initializeDatabase(db);

    app = createApp(db, TEST_JWT_SECRET);

    // Create test accounts with hashed passwords.
    const passwordHash = bcrypt.hashSync('Password123!', 4);

    const adminResult = db
      .prepare(`
        INSERT INTO users (name, email, password_hash, role)
        VALUES (?, ?, ?, ?)
      `)
      .run('Admin User', 'admin@example.com', passwordHash, 'admin');

    const userResult = db
      .prepare(`
        INSERT INTO users (name, email, password_hash, role)
        VALUES (?, ?, ?, ?)
      `)
      .run('Normal User', 'user@example.com', passwordHash, 'user');

    // Generate tokens for the two different roles.
    adminToken = jwt.sign(
      { userId: Number(adminResult.lastInsertRowid) },
      TEST_JWT_SECRET,
      { expiresIn: '1h' }
    );

    userToken = jwt.sign(
      { userId: Number(userResult.lastInsertRowid) },
      TEST_JWT_SECRET,
      { expiresIn: '1h' }
    );
  });

  afterEach(() => {
    db.close();
  });

  describe('POST /api/events', () => {
    it('allows an admin to create an event', async () => {
      const response = await createTestEvent();

      expect(response.status).toBe(201);
      expect(response.body.event).toMatchObject({
        eventCode: 'EVT-001',
        name: 'Tech Conference 2030',
        venue: 'Ahmedabad Convention Centre',
        category: 'Technology',
        ticketPrice: 499,
        seatsAvailable: 100,
      });
    });

    it('rejects event creation without authentication', async () => {
      const response = await request(app)
        .post('/api/events')
        .send(validEvent);

      expect(response.status).toBe(401);
    });

    it('prevents normal users from creating events', async () => {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${userToken}`)
        .send(validEvent);

      expect(response.status).toBe(403);
    });

    it('rejects events with invalid data', async () => {
      const response = await createTestEvent({
        name: '',
        ticketPrice: -100,
        seatsAvailable: -5,
      });

      expect(response.status).toBe(400);
    });

    it('rejects events scheduled in the past', async () => {
      const response = await createTestEvent({
        eventCode: 'EVT-PAST',
        startsAt: '2020-01-01T10:00:00.000Z',
      });

      expect(response.status).toBe(400);
    });

    it('rejects duplicate event codes', async () => {
      await createTestEvent();

      const response = await createTestEvent({
        name: 'Another Conference',
      });

      expect(response.status).toBe(409);
    });
  });

  describe('GET /api/events', () => {
    it('returns upcoming events without authentication', async () => {
      await createTestEvent();

      const response = await request(app).get('/api/events');

      expect(response.status).toBe(200);
      expect(response.body.events).toHaveLength(1);
      expect(response.body.events[0].eventCode).toBe('EVT-001');
    });

    it('does not return past events', async () => {
      // Insert a past event directly to test public listing.
      db.prepare(`
        INSERT INTO events (
          event_code, name, venue, category,
          starts_at, ticket_price, seats_available
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        'EVT-OLD',
        'Old Conference',
        'Old Venue',
        'Technology',
        '2020-01-01T10:00:00.000Z',
        100,
        20
      );

      const response = await request(app).get('/api/events');

      expect(response.status).toBe(200);
      expect(response.body.events).toHaveLength(0);
    });
  });

  describe('GET /api/events/search', () => {
    it('filters events by name', async () => {
      await createTestEvent();

      const response = await request(app)
        .get('/api/events/search')
        .query({ name: 'Tech Conference' });

      expect(response.status).toBe(200);
      expect(response.body.events).toHaveLength(1);
    });

    it('filters events by category', async () => {
      await createTestEvent();

      const response = await request(app)
        .get('/api/events/search')
        .query({ category: 'Technology' });

      expect(response.status).toBe(200);
      expect(response.body.events).toHaveLength(1);
    });

    it('filters events by price range', async () => {
      await createTestEvent();

      const response = await request(app)
        .get('/api/events/search')
        .query({ minPrice: 400, maxPrice: 600 });

      expect(response.status).toBe(200);
      expect(response.body.events).toHaveLength(1);
    });
  });

  describe('PUT /api/events/:id', () => {
    it('allows an admin to update an event', async () => {
      const created = await createTestEvent();
      const eventId = created.body.event.id;

      const response = await request(app)
        .put(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Updated Tech Conference' });

      expect(response.status).toBe(200);
      expect(response.body.event.name).toBe('Updated Tech Conference');
    });

    it('prevents normal users from updating events', async () => {
      const created = await createTestEvent();

      const response = await request(app)
        .put(`/api/events/${created.body.event.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Unauthorized Update' });

      expect(response.status).toBe(403);
    });
  });

  describe('DELETE /api/events/:id', () => {
    it('allows an admin to delete an event', async () => {
      const created = await createTestEvent();

      const response = await request(app)
        .delete(`/api/events/${created.body.event.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
    });

    it('prevents normal users from deleting events', async () => {
      const created = await createTestEvent();

      const response = await request(app)
        .delete(`/api/events/${created.body.event.id}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(response.status).toBe(403);
    });
  });

  describe('POST /api/events/:id/add-seats', () => {
    it('allows an admin to add seats to an event', async () => {
      const created = await createTestEvent();

      const response = await request(app)
        .post(`/api/events/${created.body.event.id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ additionalSeats: 50 });

      expect(response.status).toBe(200);
      expect(response.body.event.seatsAvailable).toBe(150);
    });

    it('prevents normal users from adding seats', async () => {
      const created = await createTestEvent();

      const response = await request(app)
        .post(`/api/events/${created.body.event.id}/add-seats`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ additionalSeats: 50 });

      expect(response.status).toBe(403);
    });
  });
});
