
import 'dotenv/config';

import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { createApp } from './app';
import { initializeDatabase } from './config/database';

// Read configuration from environment variables.
const PORT = Number(process.env.PORT) || 3000;
const DATABASE_PATH =
  process.env.DATABASE_PATH || './data/database.sqlite';
const JWT_SECRET = process.env.JWT_SECRET;

// Do not start the server with an insecure or missing JWT secret.
if (!JWT_SECRET || JWT_SECRET === 'change-me-in-production') {
  throw new Error('Please configure a secure JWT_SECRET in your .env file.');
}

// Resolve the database path and create its parent directory if needed.
const absoluteDatabasePath = resolve(DATABASE_PATH);
mkdirSync(dirname(absoluteDatabasePath), { recursive: true });

// Open the persistent SQLite database.
const db = new Database(absoluteDatabasePath);

// Create the required tables and enable foreign key enforcement.
initializeDatabase(db);

// Create the Express application with its dependencies.
const app = createApp(db, JWT_SECRET);

// Start the HTTP server.
const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Database connected: ${absoluteDatabasePath}`);
});

// Close the database cleanly when the process is stopped.
function shutdown(): void {
  server.close(() => {
    db.close();
    console.log('Server and database connection closed.');
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
