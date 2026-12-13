
import {
  Router,
  Request,
  Response,
  NextFunction,
} from 'express';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

// Accepts only a positive whole-number ticket quantity.
const createBookingSchema = z.object({
  tickets: z.number().int().min(1),
});

// Stores the authenticated user's database identity.
interface AuthenticatedUser {
  id: number;
  role: string;
}

// Represents the booking and event data retrieved from SQLite.
interface BookingRecord {
  id: number;
  user_id: number;
  event_id: number;
  tickets: number;
  total_price: number;
  booked_at: string;
  status: 'confirmed' | 'cancelled';
  event_name?: string;
  venue?: string;
  starts_at?: string;
}

// Converts database field names into consistent API response fields.
function formatBooking(booking: BookingRecord) {
  return {
    id: booking.id,
    userId: booking.user_id,
    eventId: booking.event_id,
    tickets: booking.tickets,
    totalPrice: booking.total_price,
    bookedAt: booking.booked_at,
    status: booking.status,
    ...(booking.event_name !== undefined && {
      eventName: booking.event_name,
    }),
    ...(booking.venue !== undefined && {
      venue: booking.venue,
    }),
    ...(booking.starts_at !== undefined && {
      startsAt: booking.starts_at,
    }),
  };
}

// Creates booking endpoints using the injected database and JWT secret.
export function createBookingRouter(
  db: Database.Database,
  jwtSecret: string
): Router {
  const router = Router();

  /**
   * Verifies the JWT and confirms that the user still exists.
   * The user ID is taken from the verified token, while the
   * user's current database record is used for authorization.
   */
  const authenticate = (
    req: Request,
    res: Response,
    next: NextFunction
  ): void => {
    const authorization = req.headers.authorization;

    if (!authorization?.startsWith('Bearer ')) {
      res.status(401).json({
        message: 'Authentication required.',
      });
      return;
    }

    try {
      const token = authorization.slice(7);
      const decoded = jwt.verify(token, jwtSecret) as jwt.JwtPayload;

      if (typeof decoded.userId !== 'number') {
        res.status(401).json({
          message: 'Invalid authentication token.',
        });
        return;
      }

      const user = db.prepare(
        'SELECT id, role FROM users WHERE id = ?'
      ).get(decoded.userId) as AuthenticatedUser | undefined;

      if (!user) {
        res.status(401).json({
          message: 'User account not found.',
        });
        return;
      }

      // Store the verified user for the protected route handlers.
      res.locals.authUser = user;
      next();
    } catch {
      res.status(401).json({
        message: 'Invalid or expired token.',
      });
    }
  };

  // Creates a booking and deducts the requested seats atomically.
  router.post(
    '/events/:id/book',
    authenticate,
    (req: Request, res: Response) => {
      try {
        const user = res.locals.authUser as AuthenticatedUser;
        const eventId = Number(req.params.id);

        // Reject invalid event IDs before querying the database.
        if (!Number.isSafeInteger(eventId) || eventId <= 0) {
          return res.status(404).json({
            message: 'Event not found.',
          });
        }

        // Validate the requested ticket quantity.
        const validation = createBookingSchema.safeParse(req.body);

        if (!validation.success) {
          return res.status(400).json({
            message: 'Invalid booking data.',
            errors: validation.error.issues,
          });
        }

        const { tickets } = validation.data;

        // Load the event to check its availability and start time.
        const event = db.prepare(`
          SELECT id, ticket_price, seats_available, starts_at
          FROM events
          WHERE id = ?
        `).get(eventId) as
          | {
              id: number;
              ticket_price: number;
              seats_available: number;
              starts_at: string;
            }
          | undefined;

        if (!event) {
          return res.status(404).json({
            message: 'Event not found.',
          });
        }

        // Tickets cannot be booked after the event has started.
        if (Date.parse(event.starts_at) <= Date.now()) {
          return res.status(400).json({
            message: 'Cannot book tickets for an event that has started.',
          });
        }

        // Check availability before attempting to create the booking.
        if (tickets > event.seats_available) {
          return res.status(400).json({
            message: 'Not enough seats available.',
          });
        }

        /*
         * Use one transaction for both operations:
         * 1. Deduct the requested seats.
         * 2. Insert the booking.
         *
         * If either operation fails, SQLite rolls back the transaction.
         */
        const createBooking = db.transaction(() => {
          const seatUpdate = db.prepare(`
            UPDATE events
            SET seats_available = seats_available - ?
            WHERE id = ? AND seats_available >= ?
          `).run(tickets, eventId, tickets);

          // Protect against insufficient seats if availability changed.
          if (seatUpdate.changes === 0) {
            return null;
          }

          // Store the total price at booking time.
          const totalPrice = event.ticket_price * tickets;

          const insertResult = db.prepare(`
            INSERT INTO bookings (
              user_id,
              event_id,
              tickets,
              total_price,
              status
            )
            VALUES (?, ?, ?, ?, 'confirmed')
          `).run(user.id, eventId, tickets, totalPrice);

          // Return the newly created booking for the API response.
          return db.prepare(`
            SELECT *
            FROM bookings
            WHERE id = ?
          `).get(insertResult.lastInsertRowid) as BookingRecord;
        });

        const booking = createBooking();

        if (!booking) {
          return res.status(400).json({
            message: 'Not enough seats available.',
          });
        }

        return res.status(201).json({
          message: 'Booking successful.',
          booking: formatBooking(booking),
        });
      } catch (error) {
        console.error('Booking creation error:', error);

        return res.status(500).json({
          message: 'Unable to create booking.',
        });
      }
    }
  );

  // Returns booking history belonging only to the authenticated user.
  router.get(
    '/bookings/me',
    authenticate,
    (req: Request, res: Response) => {
      try {
        const user = res.locals.authUser as AuthenticatedUser;

        // Join events so the user can also see event details.
        const bookings = db.prepare(`
          SELECT
            b.*,
            e.name AS event_name,
            e.venue,
            e.starts_at
          FROM bookings b
          INNER JOIN events e ON e.id = b.event_id
          WHERE b.user_id = ?
          ORDER BY b.booked_at DESC
        `).all(user.id) as BookingRecord[];

        return res.status(200).json({
          bookings: bookings.map(formatBooking),
        });
      } catch (error) {
        console.error('Booking history error:', error);

        return res.status(500).json({
          message: 'Unable to retrieve booking history.',
        });
      }
    }
  );

  // Cancels a booking only when the authenticated user owns it.
  router.post(
    '/bookings/:id/cancel',
    authenticate,
    (req: Request, res: Response) => {
      try {
        const user = res.locals.authUser as AuthenticatedUser;
        const bookingId = Number(req.params.id);

        if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
          return res.status(404).json({
            message: 'Booking not found.',
          });
        }

        // Retrieve the booking together with its event start time.
        const booking = db.prepare(`
          SELECT
            b.*,
            e.starts_at
          FROM bookings b
          INNER JOIN events e ON e.id = b.event_id
          WHERE b.id = ?
        `).get(bookingId) as
          | (BookingRecord & { starts_at: string })
          | undefined;

        if (!booking) {
          return res.status(404).json({
            message: 'Booking not found.',
          });
        }

        // A user must not be able to cancel somebody else's booking.
        if (booking.user_id !== user.id) {
          return res.status(403).json({
            message: 'You cannot cancel another user booking.',
          });
        }

        // Prevent repeated cancellation and duplicate seat restoration.
        if (booking.status === 'cancelled') {
          return res.status(409).json({
            message: 'This booking has already been cancelled.',
          });
        }

        // Cancellation is not allowed after the event has started.
        if (Date.parse(booking.starts_at) <= Date.now()) {
          return res.status(400).json({
            message: 'Cannot cancel a booking after the event has started.',
          });
        }

        /*
         * Update the booking and restore its seats in one transaction.
         * This prevents a cancelled booking from restoring seats twice.
         */
        const cancelBooking = db.transaction(() => {
          const updateResult = db.prepare(`
            UPDATE bookings
            SET status = 'cancelled'
            WHERE id = ? AND user_id = ? AND status = 'confirmed'
          `).run(bookingId, user.id);

          if (updateResult.changes === 0) {
            return null;
          }

          // Return the cancelled tickets to the event's available seats.
          db.prepare(`
            UPDATE events
            SET seats_available = seats_available + ?
            WHERE id = ?
          `).run(booking.tickets, booking.event_id);

          return db.prepare(`
            SELECT *
            FROM bookings
            WHERE id = ?
          `).get(bookingId) as BookingRecord;
        });

        const cancelledBooking = cancelBooking();

        if (!cancelledBooking) {
          return res.status(409).json({
            message: 'This booking has already been cancelled.',
          });
        }

        return res.status(200).json({
          message: 'Booking cancelled successfully.',
          booking: formatBooking(cancelledBooking),
        });
      } catch (error) {
        console.error('Booking cancellation error:', error);

        return res.status(500).json({
          message: 'Unable to cancel booking.',
        });
      }
    }
  );

  return router;
}
