
// Base URL for all backend API requests.
const API_BASE_URL = 'http://localhost:3000/api';

// Structure of an authenticated user.
export interface User {
  id: number;
  name: string;
  email: string;
  role: string;
}

// Structure of the authentication API response.
interface AuthResponse {
  message: string;
  user: User;
  token: string;
}

// Structure of a booking returned by the backend.
export interface Booking {
  id: number;
  eventId: number;
  userId: number;
  tickets: number;
  totalPrice: number;
  status: string;
  bookedAt: string;
  eventName?: string;
  venue?: string;
  startsAt?: string;
}

// Custom error class for API failures.
export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Send requests to the backend and handle API errors.
// Automatically attach the JWT token when the user is logged in.
async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  const data = await response.json();

  if (!response.ok) {
    throw new ApiError(
      data.message || 'Something went wrong.',
      response.status
    );
  }

  return data as T;
}

// Register a new user account.
export async function registerUser(
  name: string,
  email: string,
  password: string
): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  });
}

// Log in an existing user.
export async function loginUser(
  email: string,
  password: string
): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

// Save the authentication token and user information.
export function saveAuth(token: string, user: User): void {
  localStorage.setItem('authToken', token);
  localStorage.setItem('authUser', JSON.stringify(user));
}

// Retrieve the saved authentication token.
export function getAuthToken(): string | null {
  return localStorage.getItem('authToken');
}

// Retrieve the saved user information.
export function getAuthUser(): User | null {
  const user = localStorage.getItem('authUser');

  if (!user) {
    return null;
  }

  try {
    return JSON.parse(user) as User;
  } catch {
    return null;
  }
}

// Remove authentication information when the user logs out.
export function logoutUser(): void {
  localStorage.removeItem('authToken');
  localStorage.removeItem('authUser');
}

// Book tickets for an event.
export async function bookEvent(
  eventId: number,
  tickets: number
): Promise<{ message: string; booking: Booking }> {
  return apiRequest<{ message: string; booking: Booking }>(
    `/events/${eventId}/book`,
    {
      method: 'POST',
      body: JSON.stringify({ tickets }),
    }
  );
}

// Retrieve bookings belonging to the logged-in user.
export async function getMyBookings(): Promise<{
  bookings: Booking[];
}> {
  return apiRequest<{ bookings: Booking[] }>('/bookings/me');
}

// Cancel an existing booking.
export async function cancelBooking(
  bookingId: number
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(
    `/bookings/${bookingId}/cancel`,
    {
      method: 'POST',
    }
  );
}

// Structure of an event managed by administrators.
export interface EventData {
  id: number;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPrice: number;
  seatsAvailable: number;
}

// Data required to create or update an event.
export interface EventInput {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPrice: number;
  seatsAvailable: number;
}

// Create a new event (administrator only).
export async function createEvent(
  event: EventInput
): Promise<{ message: string; event: EventData }> {
  return apiRequest<{ message: string; event: EventData }>('/events', {
    method: 'POST',
    body: JSON.stringify(event),
  });
}

// Update an existing event (administrator only).
export async function updateEvent(
  eventId: number,
  updates: Partial<EventInput>
): Promise<{ message: string; event: EventData }> {
  return apiRequest<{ message: string; event: EventData }>(
    `/events/${eventId}`,
    {
      method: 'PUT',
      body: JSON.stringify(updates),
    }
  );
}

// Add additional seats to an event (administrator only).
export async function addEventSeats(
  eventId: number,
  additionalSeats: number
): Promise<{ message: string; event: EventData }> {
  return apiRequest<{ message: string; event: EventData }>(
    `/events/${eventId}/add-seats`,
    {
      method: 'POST',
      body: JSON.stringify({ additionalSeats }),
    }
  );
}

// Delete an event (administrator only).
export async function deleteEvent(
  eventId: number
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/events/${eventId}`, {
    method: 'DELETE',
  });
}
