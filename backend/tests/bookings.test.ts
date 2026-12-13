
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

import { initializeDatabase } from '../src/config/database';
import { createApp } from '../src/app';

const TEST_JWT_SECRET = 'test-booking-secret';

describe('Booking Management API', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let userToken: string;
  let anotherUserToken: string;
  let userId: number;
  let anotherUserId: number;

  beforeEach(() => {
    // Create a fresh in-memory database for every test.
    db = new Database(':memory:');
    initializeDatabase(db);

    app = createApp(db, TEST_JWT_SECRET);

    // Insert two users to test booking ownership.
    const userResult = db.prepare(`
      INSERT INTO users (name, email, password_hash, role)
      VALUES (?, ?, ?, ?)
    `).run('Test User', 'booking@test.com', 'hashed-password', 'user');

    userId = Number(userResult.lastInsertRowid);

    const anotherUserResult = db.prepare(`
      INSERT INTO users (name, email, password_hash, role)
      VALUES (?, ?, ?, ?)
    `).run('Another User', 'another@test.com', 'hashed-password', 'user');

    anotherUserId = Number(anotherUserResult.lastInsertRowid);

    // Generate JWT tokens for both users.
    userToken = jwt.sign({ userId }, TEST_JWT_SECRET);
    anotherUserToken = jwt.sign(
      { userId: anotherUserId },
      TEST_JWT_SECRET
    );
  });

  afterEach(() => {
    db.close();
  });

  // Helper function to create an upcoming event.
  function createTestEvent(seatsAvailable = 10): number {
    const result = db.prepare(`
      INSERT INTO events (
        event_code,
        name,
        venue,
        category,
        starts_at,
        ticket_price,
        seats_available
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      `EVT-${Date.now()}-${Math.random()}`,
      'Test Technology Conference',
      'Ahmedabad Convention Centre',
      'Technology',
      '2030-06-15T18:00:00.000Z',
      499,
      seatsAvailable
    );

    return Number(result.lastInsertRowid);
  }

  describe('POST /api/events/:id/book', () => {
    it('allows an authenticated user to book tickets', async () => {
      const eventId = createTestEvent();

      const response = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 2 });

      expect(response.status).toBe(201);
      expect(response.body.booking.tickets).toBe(2);
      expect(response.body.booking.totalPrice).toBe(998);

      const event = db.prepare(
        'SELECT seats_available FROM events WHERE id = ?'
      ).get(eventId) as { seats_available: number };

      expect(event.seats_available).toBe(8);
    });

    it('rejects booking without authentication', async () => {
      const eventId = createTestEvent();

      const response = await request(app)
        .post(`/api/events/${eventId}/book`)
        .send({ tickets: 2 });

      expect(response.status).toBe(401);
    });

    it('rejects zero or negative ticket quantities', async () => {
      const eventId = createTestEvent();

      const response = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 0 });

      expect(response.status).toBe(400);
    });

    it('rejects booking more tickets than available seats', async () => {
      const eventId = createTestEvent(2);

      const response = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 5 });

      expect(response.status).toBe(400);

      const event = db.prepare(
        'SELECT seats_available FROM events WHERE id = ?'
      ).get(eventId) as { seats_available: number };

      expect(event.seats_available).toBe(2);
    });

    it('rejects booking for a non-existent event', async () => {
      const response = await request(app)
        .post('/api/events/99999/book')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 1 });

      expect(response.status).toBe(404);
    });

    it('rejects booking for an event that has already started', async () => {
      const eventId = createTestEvent();

      db.prepare(
        'UPDATE events SET starts_at = ? WHERE id = ?'
      ).run('2020-01-01T10:00:00.000Z', eventId);

      const response = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 1 });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /api/bookings/me', () => {
    it('returns the authenticated user booking history', async () => {
      const eventId = createTestEvent();

      await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 2 });

      const response = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userToken}`);

      expect(response.status).toBe(200);
      expect(response.body.bookings).toHaveLength(1);
      expect(response.body.bookings[0].tickets).toBe(2);
    });

    it('does not return another user booking history', async () => {
      const eventId = createTestEvent();

      await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 1 });

      const response = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${anotherUserToken}`);

      expect(response.status).toBe(200);
      expect(response.body.bookings).toHaveLength(0);
    });

    it('rejects requests without authentication', async () => {
      const response = await request(app)
        .get('/api/bookings/me');

      expect(response.status).toBe(401);
    });
  });

  describe('POST /api/bookings/:id/cancel', () => {
    async function createBooking(token = userToken): Promise<number> {
      const eventId = createTestEvent();

      const response = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${token}`)
        .send({ tickets: 2 });

      expect(response.status).toBe(201);

      return response.body.booking.id;
    }

    it('allows the booking owner to cancel a booking', async () => {
      const eventId = createTestEvent();

      const bookingResponse = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 2 });

      const bookingId = bookingResponse.body.booking.id;

      const response = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(response.status).toBe(200);
      expect(response.body.booking.status).toBe('cancelled');

      const event = db.prepare(
        'SELECT seats_available FROM events WHERE id = ?'
      ).get(eventId) as { seats_available: number };

      expect(event.seats_available).toBe(10);
    });

    it('prevents another user from cancelling the booking', async () => {
      const bookingId = await createBooking();

      const response = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${anotherUserToken}`);

      expect(response.status).toBe(403);
    });

    it('prevents cancelling the same booking twice', async () => {
      const bookingId = await createBooking();

      await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userToken}`);

      const response = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(response.status).toBe(409);
    });

    it('prevents cancelling a booking after the event starts', async () => {
      const eventId = createTestEvent();

      const bookingResponse = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 2 });

      const bookingId = bookingResponse.body.booking.id;

      db.prepare(
        'UPDATE events SET starts_at = ? WHERE id = ?'
      ).run('2020-01-01T10:00:00.000Z', eventId);

      const response = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(response.status).toBe(400);
    });

    it('rejects cancellation without authentication', async () => {
      const bookingId = await createBooking();

      const response = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`);

      expect(response.status).toBe(401);
    });

    it('returns 404 when the booking does not exist', async () => {
      const response = await request(app)
        .post('/api/bookings/99999/cancel')
        .set('Authorization', `Bearer ${userToken}`);

      expect(response.status).toBe(404);
    });
  });
});
