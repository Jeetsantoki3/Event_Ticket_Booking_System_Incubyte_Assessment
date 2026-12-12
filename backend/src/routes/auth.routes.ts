
import { Router, Request, Response } from 'express';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

// Defines the data required to register an account.
const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
});

// Defines the data required to log in.
const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});

// Creates the authentication routes using injected dependencies.
export function createAuthRouter(
  db: Database.Database,
  jwtSecret: string
): Router {
  const router = Router();

  // Register a new account.
  router.post('/register', async (req: Request, res: Response) => {
    try {
      const validation = registerSchema.safeParse(req.body);

      if (!validation.success) {
        return res.status(400).json({
          message: 'Invalid registration data.',
          errors: validation.error.issues,
        });
      }

      const { name, email, password } = validation.data;

      // Check for an existing account before inserting.
      const existingUser = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(email);

      if (existingUser) {
        return res.status(409).json({
          message: 'An account with this email already exists.',
        });
      }

      // Never accept the role from public registration input.
      const passwordHash = await bcrypt.hash(password, 12);

      const result = db
        .prepare(`
          INSERT INTO users (name, email, password_hash, role)
          VALUES (?, ?, ?, 'user')
        `)
        .run(name, email, passwordHash);

      const user = db
        .prepare(`
          SELECT id, name, email, role, created_at
          FROM users
          WHERE id = ?
        `)
        .get(result.lastInsertRowid);

      if (!user) {
        return res.status(500).json({
          message: 'Unable to create user account.',
        });
      }

      // Sign a token containing the new user's ID.
      const token = jwt.sign(
        { userId: result.lastInsertRowid },
        jwtSecret,
        { expiresIn: '1d' }
      );

      return res.status(201).json({
        message: 'Registration successful.',
        user,
        token,
      });
    } catch (error) {
      console.error('Registration error:', error);

      return res.status(500).json({
        message: 'Internal server error.',
      });
    }
  });

  // Authenticate an existing account.
  router.post('/login', async (req: Request, res: Response) => {
    try {
      const validation = loginSchema.safeParse(req.body);

      if (!validation.success) {
        return res.status(400).json({
          message: 'Invalid login data.',
          errors: validation.error.issues,
        });
      }

      const { email, password } = validation.data;

      // Retrieve the password hash only for authentication.
      const userRecord = db
        .prepare(`
          SELECT id, name, email, password_hash, role
          FROM users
          WHERE email = ?
        `)
        .get(email) as
        | {
            id: number;
            name: string;
            email: string;
            password_hash: string;
            role: string;
          }
        | undefined;

      // Use the same response for unknown emails and wrong passwords.
      if (!userRecord) {
        return res.status(401).json({
          message: 'Invalid email or password.',
        });
      }

      const passwordMatches = await bcrypt.compare(
        password,
        userRecord.password_hash
      );

      if (!passwordMatches) {
        return res.status(401).json({
          message: 'Invalid email or password.',
        });
      }

      const token = jwt.sign(
        { userId: userRecord.id },
        jwtSecret,
        { expiresIn: '1d' }
      );

      // Never expose the stored password hash in the response.
      const user = {
        id: userRecord.id,
        name: userRecord.name,
        email: userRecord.email,
        role: userRecord.role,
      };

      return res.status(200).json({
        message: 'Login successful.',
        user,
        token,
      });
    } catch (error) {
      console.error('Login error:', error);

      return res.status(500).json({
        message: 'Internal server error.',
      });
    }
  });

  return router;
}
