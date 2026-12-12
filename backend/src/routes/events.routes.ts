
import {
  Router,
  Request,
  Response,
  NextFunction,
} from 'express';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

// Validates the data required to create an event.
const createEventSchema = z.object({
  eventCode: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(150),
  venue: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(100),
  startsAt: z.string().refine(
    (value) => Number.isFinite(Date.parse(value)),
    'A valid event date is required.'
  ),
  ticketPrice: z.number().positive(),
  seatsAvailable: z.number().int().nonnegative(),
});

// Allows partial updates without accepting an empty update.
const updateEventSchema = createEventSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0);

// Validates additional seats.
const addSeatsSchema = z.object({
  additionalSeats: z.number().int().positive(),
});

// Defines the user information loaded from the database.
interface AuthenticatedUser {
  id: number;
  role: string;
}

// Converts SQLite event records into the API response format.
function formatEvent(event: Record<string, unknown>) {
  return {
    id: event.id,
    eventCode: event.event_code,
    name: event.name,
    venue: event.venue,
    category: event.category,
    startsAt: event.starts_at,
    ticketPrice: event.ticket_price,
    seatsAvailable: event.seats_available,
    createdAt: event.created_at,
    updatedAt: event.updated_at,
  };
}

// Creates event endpoints with injected database and JWT secret.
export function createEventRouter(
  db: Database.Database,
  jwtSecret: string
): Router {
  const router = Router();

  /**
   * Authentication middleware.
   * Verifies the JWT and loads the current user's role from SQLite.
   */
  const authenticate = (
    req: Request,
    res: Response,
    next: NextFunction
  ): void => {
    const authorization = req.headers.authorization;

    if (!authorization?.startsWith('Bearer ')) {
      res.status(401).json({ message: 'Authentication required.' });
      return;
    }

    try {
      const token = authorization.slice(7);
      const decoded = jwt.verify(token, jwtSecret) as jwt.JwtPayload;

      if (typeof decoded.userId !== 'number') {
        res.status(401).json({ message: 'Invalid authentication token.' });
        return;
      }

      // Read the current role from the database instead of trusting
      // role information supplied by the token.
      const user = db.prepare(
        'SELECT id, role FROM users WHERE id = ?'
      ).get(decoded.userId) as AuthenticatedUser | undefined;

      if (!user) {
        res.status(401).json({ message: 'User account not found.' });
        return;
      }

      res.locals.authUser = user;
      next();
    } catch {
      res.status(401).json({ message: 'Invalid or expired token.' });
    }
  };

  // Restricts management operations to administrator accounts.
  const requireAdmin = (
    _req: Request,
    res: Response,
    next: NextFunction
  ): void => {
    const user = res.locals.authUser as AuthenticatedUser | undefined;

    if (user?.role !== 'admin') {
      res.status(403).json({
        message: 'Administrator access required.',
      });
      return;
    }

    next();
  };

  // Converts database records to the standard event response.
  function getEventById(id: number) {
    const event = db.prepare(
      'SELECT * FROM events WHERE id = ?'
    ).get(id) as Record<string, unknown> | undefined;

    return event ? formatEvent(event) : undefined;
  }

  // CREATE EVENT — administrator only.
  router.post(
    '/',
    authenticate,
    requireAdmin,
    (req: Request, res: Response) => {
      const validation = createEventSchema.safeParse(req.body);

      if (!validation.success) {
        res.status(400).json({
          message: 'Invalid event data.',
          errors: validation.error.issues,
        });
        return;
      }

      const event = validation.data;

      // Prevent creation of events scheduled in the past.
      if (Date.parse(event.startsAt) <= Date.now()) {
        res.status(400).json({
          message: 'Events must be scheduled in the future.',
        });
        return;
      }

      try {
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
          event.eventCode,
          event.name,
          event.venue,
          event.category,
          event.startsAt,
          event.ticketPrice,
          event.seatsAvailable
        );

        res.status(201).json({
          message: 'Event created successfully.',
          event: getEventById(Number(result.lastInsertRowid)),
        });
      } catch (error) {
        // SQLite unique constraint error for duplicate event codes.
        if (
          error instanceof Error &&
          error.message.includes('UNIQUE constraint failed')
        ) {
          res.status(409).json({
            message: 'Event code already exists.',
          });
          return;
        }

        console.error('Create event error:', error);
        res.status(500).json({ message: 'Unable to create event.' });
      }
    }
  );

  // SEARCH EVENTS — public access.
  router.get('/search', (req: Request, res: Response) => {
    const conditions = ['datetime(starts_at) > datetime(?)'];
    const values: (string | number)[] = [new Date().toISOString()];

    // Build filters only for query parameters that were provided.
    const filters = [
      { key: 'name', column: 'name', operator: 'LIKE' },
      { key: 'venue', column: 'venue', operator: 'LIKE' },
      { key: 'category', column: 'category', operator: 'LIKE' },
    ];

    for (const filter of filters) {
      const value = req.query[filter.key];

      if (typeof value === 'string' && value.trim()) {
        conditions.push(`${filter.column} ${filter.operator} ?`);
        values.push(`%${value.trim()}%`);
      }
    }

    const minPrice = Number(req.query.minPrice);
    if (req.query.minPrice !== undefined && Number.isFinite(minPrice)) {
      conditions.push('ticket_price >= ?');
      values.push(minPrice);
    }

    const maxPrice = Number(req.query.maxPrice);
    if (req.query.maxPrice !== undefined && Number.isFinite(maxPrice)) {
      conditions.push('ticket_price <= ?');
      values.push(maxPrice);
    }

    const dateFrom = req.query.dateFrom;
    if (typeof dateFrom === 'string' && Number.isFinite(Date.parse(dateFrom))) {
      conditions.push('datetime(starts_at) >= datetime(?)');
      values.push(dateFrom);
    }

    const dateTo = req.query.dateTo;
    if (typeof dateTo === 'string' && Number.isFinite(Date.parse(dateTo))) {
      conditions.push('datetime(starts_at) <= datetime(?)');
      values.push(dateTo);
    }

    try {
      const events = db.prepare(`
        SELECT * FROM events
        WHERE ${conditions.join(' AND ')}
        ORDER BY starts_at ASC
      `).all(...values) as Record<string, unknown>[];

      res.status(200).json({
        events: events.map(formatEvent),
      });
    } catch (error) {
      console.error('Search events error:', error);
      res.status(500).json({ message: 'Unable to search events.' });
    }
  });

  // LIST UPCOMING EVENTS — public access.
  router.get('/', (_req: Request, res: Response) => {
    try {
      const events = db.prepare(`
        SELECT * FROM events
        WHERE datetime(starts_at) > datetime('now')
        ORDER BY starts_at ASC
      `).all() as Record<string, unknown>[];

      res.status(200).json({
        events: events.map(formatEvent),
      });
    } catch (error) {
      console.error('List events error:', error);
      res.status(500).json({ message: 'Unable to retrieve events.' });
    }
  });

  // UPDATE EVENT — administrator only.
  router.put(
    '/:id',
    authenticate,
    requireAdmin,
    (req: Request, res: Response) => {
      const id = Number(req.params.id);

      if (!Number.isSafeInteger(id) || id <= 0) {
        res.status(400).json({ message: 'Invalid event ID.' });
        return;
      }

      const validation = updateEventSchema.safeParse(req.body);

      if (!validation.success) {
        res.status(400).json({
          message: 'Invalid event update data.',
          errors: validation.error.issues,
        });
        return;
      }

      const updates = validation.data;

      if (
        updates.startsAt &&
        Date.parse(updates.startsAt) <= Date.now()
      ) {
        res.status(400).json({
          message: 'Events must be scheduled in the future.',
        });
        return;
      }

      const existingEvent = getEventById(id);

      if (!existingEvent) {
        res.status(404).json({ message: 'Event not found.' });
        return;
      }

      const columnMap: Record<string, string> = {
        eventCode: 'event_code',
        name: 'name',
        venue: 'venue',
        category: 'category',
        startsAt: 'starts_at',
        ticketPrice: 'ticket_price',
        seatsAvailable: 'seats_available',
      };

      try {
        const entries = Object.entries(updates);

        const setClause = entries
          .map(([key]) => `${columnMap[key]} = ?`)
          .concat(["updated_at = datetime('now')"])
          .join(', ');

        const values = entries.map(([, value]) => value);

        db.prepare(`
          UPDATE events
          SET ${setClause}
          WHERE id = ?
        `).run(...values, id);

        res.status(200).json({
          message: 'Event updated successfully.',
          event: getEventById(id),
        });
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.includes('UNIQUE constraint failed')
        ) {
          res.status(409).json({
            message: 'Event code already exists.',
          });
          return;
        }

        console.error('Update event error:', error);
        res.status(500).json({ message: 'Unable to update event.' });
      }
    }
  );

  // DELETE EVENT — administrator only.
  router.delete(
    '/:id',
    authenticate,
    requireAdmin,
    (req: Request, res: Response) => {
      const id = Number(req.params.id);

      if (!Number.isSafeInteger(id) || id <= 0) {
        res.status(400).json({ message: 'Invalid event ID.' });
        return;
      }

      try {
        const result = db.prepare(
          'DELETE FROM events WHERE id = ?'
        ).run(id);

        if (result.changes === 0) {
          res.status(404).json({ message: 'Event not found.' });
          return;
        }

        res.status(200).json({
          message: 'Event deleted successfully.',
        });
      } catch (error) {
        // Existing bookings reference events with ON DELETE RESTRICT.
        if (
          error instanceof Error &&
          error.message.includes('FOREIGN KEY constraint failed')
        ) {
          res.status(409).json({
            message: 'Cannot delete an event with existing bookings.',
          });
          return;
        }

        console.error('Delete event error:', error);
        res.status(500).json({ message: 'Unable to delete event.' });
      }
    }
  );

  // ADD SEATS — administrator only.
  router.post(
    '/:id/add-seats',
    authenticate,
    requireAdmin,
    (req: Request, res: Response) => {
      const id = Number(req.params.id);

      if (!Number.isSafeInteger(id) || id <= 0) {
        res.status(400).json({ message: 'Invalid event ID.' });
        return;
      }

      const validation = addSeatsSchema.safeParse(req.body);

      if (!validation.success) {
        res.status(400).json({
          message: 'Invalid additional seat count.',
          errors: validation.error.issues,
        });
        return;
      }

      const existingEvent = getEventById(id);

      if (!existingEvent) {
        res.status(404).json({ message: 'Event not found.' });
        return;
      }

      try {
        db.prepare(`
          UPDATE events
          SET seats_available = seats_available + ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(validation.data.additionalSeats, id);

        res.status(200).json({
          message: 'Seats added successfully.',
          event: getEventById(id),
        });
      } catch (error) {
        console.error('Add seats error:', error);
        res.status(500).json({ message: 'Unable to add seats.' });
      }
    }
  );

  return router;
}
