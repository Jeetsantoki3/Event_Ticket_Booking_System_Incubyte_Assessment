# Event Ticket Booking System

A full-stack web application developed as part of the Incubyte assessment. The system allows users to explore upcoming events, search and filter events, book tickets, and manage their bookings. Administrators can manage events and ticket availability.

## Features

### User Features
- User registration and login.
- JWT-based authentication.
- Browse upcoming events.
- Search events by name or venue.
- Filter events by category and date.
- Book one or more tickets.
- View personal booking history.
- Cancel eligible bookings.
- View booking status and total price.

### Admin Features
- Create new events.
- Update existing event details.
- Delete events when permitted.
- Add seats to existing events.
- Manage event information and ticket availability.

## Technology Stack

### Frontend
- React 19
- TypeScript
- Vite
- Tailwind CSS

### Backend
- Node.js
- Express 5
- TypeScript
- SQLite
- better-sqlite3
- JWT Authentication
- bcryptjs
- Zod validation

### Testing
- Vitest
- Supertest

## Project Structure

```text
Event_Ticket_Booking_System_Incubyte_Assessment/
│
├── backend/
│   ├── src/
│   ├── tests/
│   ├── data/
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
│
├── frontend/
│   ├── public/
│   ├── src/
│   ├── package.json
│   └── vite.config.ts
│
├── tests/
└── README.md
```

## Requirements

Install the following before running the project:

- Node.js
- npm
- Git

## Installation and Setup

Clone the repository:

```bash
git clone https://github.com/Jeetsantoki3/Event_Ticket_Booking_System_Incubyte_Assessment.git
cd Event_Ticket_Booking_System_Incubyte_Assessment
```

### 1. Backend Setup

Open a terminal in the backend folder:

```bash
cd backend
npm install
```

Create a `.env` file using `.env.example` as a template.

Configure the following environment variables:

```env
PORT=3000
NODE_ENV=development
DATABASE_PATH=./data/database.sqlite
JWT_SECRET=your-secure-secret
JWT_EXPIRES_IN=1d
CORS_ORIGIN=http://localhost:5173
```

Use a strong private JWT secret. Do not commit your `.env` file.

Start the backend development server:

```bash
npm run dev
```

Backend URL: `http://localhost:3000`

### 2. Frontend Setup

Open another terminal in the frontend folder:

```bash
cd frontend
npm install
npm run dev
```

Frontend URL: `http://localhost:5173`

Keep both development servers running while using the application.

## API Endpoints

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register a new user |
| POST | `/api/auth/login` | Log in a user |

### Events

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/events` | Get upcoming events |
| GET | `/api/events/search` | Search and filter events |
| POST | `/api/events` | Create an event (Admin) |
| PUT | `/api/events/:id` | Update an event (Admin) |
| DELETE | `/api/events/:id` | Delete an event (Admin) |
| POST | `/api/events/:id/add-seats` | Add seats (Admin) |

### Bookings

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/events/:id/book` | Book event tickets |
| GET | `/api/bookings/me` | Get the logged-in user's bookings |
| POST | `/api/bookings/:id/cancel` | Cancel an eligible booking |

Protected endpoints require a valid JWT access token. Administrative endpoints require administrator authorization.

## Business Rules

- Event codes must be unique.
- Past events cannot be created.
- Ticket quantities must be whole numbers greater than or equal to one.
- Users cannot book more tickets than the available seats.
- Booking totals are calculated using the ticket price at booking time.
- Only the booking owner can cancel their booking.
- Cancellation is permitted only before the event starts.
- Cancelled bookings cannot be cancelled again.
- Successful cancellation restores the booked seats.

## Running Tests

From the backend directory:

```bash
npm test
```

### Latest Backend Test Results

- Test files passed: 4
- Tests passed: 63
- Tests failed: 0

### Backend Production Build

```bash
npm run build
```

### Frontend Production Build

From the project root:

```bash
cd frontend
npm run build
```

## AI Usage

AI assistance was used during development to support:

- Understanding the assessment requirements and planning the application.
- Designing the backend API and database structure.
- Implementing authentication, event management, and booking functionality.
- Writing and improving automated tests.
- Developing React frontend features and resolving TypeScript errors.
- Preparing project documentation and troubleshooting build issues.

All generated code and suggestions were reviewed, tested, and adjusted during implementation.

### Reflection

Using AI helped speed up development, understand unfamiliar implementation details, and troubleshoot errors. Testing and manually verifying the application helped confirm that the implemented features worked as expected.

## Security Notes

- Passwords are stored as bcrypt hashes.
- Authentication uses JWT tokens.
- Administrative operations require authorization.
- Environment secrets and local database files should not be committed to the public repository.

## Author

Developed as part of the Incubyte Event Ticket Booking System assessment.

**GitHub Repository:**
https://github.com/Jeetsantoki3/Event_Ticket_Booking_System_Incubyte_Assessment
