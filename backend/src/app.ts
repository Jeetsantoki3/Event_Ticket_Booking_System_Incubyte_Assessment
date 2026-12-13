
import cors from 'cors';
import express, { Express } from 'express';
import Database from 'better-sqlite3';

import { createAuthRouter } from './routes/auth.routes';
import { createEventRouter } from './routes/events.routes';
import { createBookingRouter } from './routes/bookings.routes';

/**
 * Creates an Express application.
 *
 * Dependencies are injected so that tests can use isolated
 * in-memory databases instead of the production database.
 *
 * @param db - SQLite database connection.
 * @param jwtSecret - Secret used to sign authentication tokens.
 * @returns Configured Express application.
 */
export function createApp(
  db: Database.Database,
  jwtSecret: string
): Express {
  const app: Express = express();

  // Enable cross-origin requests from the frontend.
  app.use(cors());

  // Parse incoming JSON request bodies.
  app.use(express.json());

  // Register authentication endpoints.
  app.use('/api/auth', createAuthRouter(db, jwtSecret));

  // Register event management endpoints.
  app.use('/api/events', createEventRouter(db, jwtSecret));

  // Register booking and cancellation endpoints.
  app.use('/api', createBookingRouter(db, jwtSecret));
  return app;
}
