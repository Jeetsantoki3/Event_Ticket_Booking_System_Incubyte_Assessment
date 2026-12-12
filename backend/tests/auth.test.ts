
import Database from 'better-sqlite3';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { createApp } from '../src/app';
import { initializeDatabase } from '../src/config/database';

// A fixed secret keeps token tests predictable and independent of .env.
const TEST_JWT_SECRET = 'test-secret-for-authentication';

describe('Authentication API', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    // Each test receives a fresh in-memory database.
    db = new Database(':memory:');
    initializeDatabase(db);

    // Inject the database and JWT secret instead of using global state.
    app = createApp(db, TEST_JWT_SECRET);
  });

  afterEach(() => {
    // Close the test database to avoid leaking connections between tests.
    db.close();
  });

  describe('POST /api/auth/register', () => {
    it('registers a new user and returns a JWT', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Test User',
          email: 'test@example.com',
          password: 'Password123!',
        });

      expect(response.status).toBe(201);
      expect(response.body.user).toMatchObject({
        name: 'Test User',
        email: 'test@example.com',
        role: 'user',
      });
      expect(response.body.user.password_hash).toBeUndefined();
      expect(typeof response.body.token).toBe('string');

      // Verify that the returned token was signed with our test secret.
      const decoded = jwt.verify(
        response.body.token,
        TEST_JWT_SECRET
      ) as jwt.JwtPayload;

      expect(decoded.userId).toBe(response.body.user.id);
    });

    it('does not allow public registration as an admin', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Attempted Admin',
          email: 'admin@example.com',
          password: 'Password123!',
          role: 'admin',
        });

      expect(response.status).toBe(201);
      expect(response.body.user.role).toBe('user');
    });

    it('rejects an already registered email address', async () => {
      const user = {
        name: 'Test User',
        email: 'duplicate@example.com',
        password: 'Password123!',
      };

      await request(app).post('/api/auth/register').send(user);

      const response = await request(app)
        .post('/api/auth/register')
        .send(user);

      expect(response.status).toBe(409);
    });

    it('rejects invalid registration data', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          name: '',
          email: 'not-an-email',
          password: '123',
        });

      expect(response.status).toBe(400);
    });

    it('stores a hashed password instead of plain text', async () => {
      await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Secure User',
          email: 'secure@example.com',
          password: 'Password123!',
        });

      const storedUser = db
        .prepare('SELECT password_hash FROM users WHERE email = ?')
        .get('secure@example.com') as
        | { password_hash: string }
        | undefined;

      expect(storedUser).toBeDefined();
      expect(storedUser?.password_hash).not.toBe('Password123!');
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      // Create a known account for the login tests.
      await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Login User',
          email: 'login@example.com',
          password: 'Password123!',
        });
    });

    it('logs in with valid credentials and returns a JWT', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'login@example.com',
          password: 'Password123!',
        });

      expect(response.status).toBe(200);
      expect(response.body.user.email).toBe('login@example.com');
      expect(typeof response.body.token).toBe('string');
    });

    it('rejects an incorrect password', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'login@example.com',
          password: 'WrongPassword123!',
        });

      expect(response.status).toBe(401);
    });

    it('rejects an email address that is not registered', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'unknown@example.com',
          password: 'Password123!',
        });

      expect(response.status).toBe(401);
    });

    it('rejects missing login fields', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'login@example.com',
        });

      expect(response.status).toBe(400);
    });
  });
});
