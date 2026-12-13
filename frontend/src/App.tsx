
import { useEffect, useState, type FormEvent } from 'react';
import {
  getAuthUser,
  loginUser,
  registerUser,
  saveAuth,
  logoutUser,
  bookEvent,
  getMyBookings,
  cancelBooking as cancelBookingRequest,
  createEvent,
  updateEvent,
  addEventSeats,
  deleteEvent,
  type User,
  type Booking,
  type EventInput,
} from './services/api';

// Structure of an event returned by the backend.
interface Event {
  id: number;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPrice: number;
  seatsAvailable: number;
}

// Available application popup screens.
type Dialog = 'login' | 'register' | 'booking' | 'bookings' | null;

// Empty event form used when creating a new event.
const emptyEventForm: EventInput = {
  eventCode: '',
  name: '',
  venue: '',
  category: '',
  startsAt: '',
  ticketPrice: 0,
  seatsAvailable: 0,
};

// Main application component.
function App() {
  // Store upcoming events and loading information.
  const [events, setEvents] = useState<Event[]>([]);

  // Search and filter states for the event listing.
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedDate, setSelectedDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [eventError, setEventError] = useState('');

  // Store authenticated user information.
  const [authUser, setAuthUser] = useState<User | null>(() => getAuthUser());

  // Manage the active popup.
  const [dialog, setDialog] = useState<Dialog>(null);

  // Store authentication form information.
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Store booking information.
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [ticketQuantity, setTicketQuantity] = useState(1);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState('');

  // Store the logged-in user's booking history.
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState('');
  const [bookingMessage, setBookingMessage] = useState('');

  // Store administrator dashboard information.
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [adminMessage, setAdminMessage] = useState('');
  const [adminError, setAdminError] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [eventForm, setEventForm] = useState<EventInput>(emptyEventForm);

  // Load upcoming events from the backend.
  async function loadEvents() {
    try {
      setEventError('');

      const response = await fetch('http://localhost:3000/api/events');

      if (!response.ok) {
        throw new Error('Unable to load events.');
      }

      const data = await response.json();
      setEvents(data.events || []);
    } catch {
      setEventError('Unable to connect to the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  // Load events when the application starts.
useEffect(() => {
  let isActive = true;

  async function fetchInitialEvents() {
    try {
      const response = await fetch('http://localhost:3000/api/events');

      if (!response.ok) {
        throw new Error('Unable to load events.');
      }

      const data = await response.json();

      if (isActive) {
        setEvents(data.events || []);
        setEventError('');
      }
    } catch {
      if (isActive) {
        setEventError('Unable to connect to the server. Please try again.');
      }
    } finally {
      if (isActive) {
        setLoading(false);
      }
    }
  }

  void fetchInitialEvents();

  return () => {
    isActive = false;
  };
}, []);

  // Format event dates for display.
  function formatDate(date: string): string {
    return new Date(date).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  // Format prices using Indian currency.
  function formatPrice(price: number): string {
    return `₹${price.toLocaleString('en-IN')}`;
  }

  // Check whether an event has already started.
  function isPastEvent(date: string): boolean {
  return new Date(date).getTime() <= new Date().getTime();
}

  // Convert an ISO date into the value required by datetime-local inputs.
  function toLocalDateTime(date: string): string {
    const localDate = new Date(date);
    const adjustedDate = new Date(
      localDate.getTime() - localDate.getTimezoneOffset() * 60000
    );

    return adjustedDate.toISOString().slice(0, 16);
  }

  // Open the authentication popup.
  function openAuth(mode: 'login' | 'register') {
    setName('');
    setEmail('');
    setPassword('');
    setAuthError('');
    setDialog(mode);
  }

  // Handle login and registration.
  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError('');
    setAuthLoading(true);

    try {
      const response =
        dialog === 'register'
          ? await registerUser(name, email, password)
          : await loginUser(email, password);

      // Save the returned JWT and user information.
      saveAuth(response.token, response.user);
      setAuthUser(response.user);
      setPassword('');
      setDialog(null);
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : 'Authentication failed.'
      );
    } finally {
      setAuthLoading(false);
    }
  }

  // Log out the current user.
  function handleLogout() {
    logoutUser();
    setAuthUser(null);
    setBookings([]);
    setDialog(null);
    setAdminPanelOpen(false);
  }

  // Open the booking popup for the selected event.
  function openBooking(event: Event) {
    if (!authUser) {
      openAuth('login');
      return;
    }

    setSelectedEvent(event);
    setTicketQuantity(1);
    setBookingError('');
    setDialog('booking');
  }

  // Calculate the total booking price.
  const totalPrice = selectedEvent
    ? selectedEvent.ticketPrice * ticketQuantity
    : 0;

  // Submit the booking to the backend.
  async function handleBookingSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedEvent) return;

    setBookingLoading(true);
    setBookingError('');

    try {
      await bookEvent(selectedEvent.id, ticketQuantity);

      // Refresh event availability after booking.
      await loadEvents();

      // Close the booking popup after success.
      setDialog(null);
      setBookingMessage('Your tickets have been booked successfully.');
    } catch (error) {
      setBookingError(
        error instanceof Error ? error.message : 'Unable to book tickets.'
      );
    } finally {
      setBookingLoading(false);
    }
  }

  // Retrieve booking history for the authenticated user.
  async function openMyBookings() {
    setDialog('bookings');
    setBookingsLoading(true);
    setBookingsError('');
    setBookingMessage('');

    try {
      const response = await getMyBookings();
      setBookings(response.bookings || []);
    } catch (error) {
      setBookingsError(
        error instanceof Error
          ? error.message
          : 'Unable to retrieve your bookings.'
      );
    } finally {
      setBookingsLoading(false);
    }
  }

  // Cancel a booking and refresh booking history.
  async function handleCancelBooking(bookingId: number) {
    const confirmed = window.confirm(
      'Are you sure you want to cancel this booking?'
    );

    if (!confirmed) return;

    setBookingsError('');
    setBookingMessage('');

    try {
      const response = await cancelBookingRequest(bookingId);

      setBookingMessage(response.message || 'Booking cancelled successfully.');

      // Refresh the booking list and event seat availability.
      const updatedBookings = await getMyBookings();
      setBookings(updatedBookings.bookings || []);
      await loadEvents();
    } catch (error) {
      setBookingsError(
        error instanceof Error ? error.message : 'Unable to cancel booking.'
      );
    }
  }

  // Reset the event form before creating a new event.
  function openCreateEventForm() {
    setEditingEventId(null);
    setEventForm(emptyEventForm);
    setAdminError('');
    setAdminMessage('');
  }

  // Load an existing event into the form for editing.
  function openEditEventForm(event: Event) {
    setEditingEventId(event.id);
    setAdminError('');
    setAdminMessage('');

    setEventForm({
      eventCode: event.eventCode,
      name: event.name,
      venue: event.venue,
      category: event.category,
      startsAt: toLocalDateTime(event.startsAt),
      ticketPrice: event.ticketPrice,
      seatsAvailable: event.seatsAvailable,
    });

    document.getElementById('admin-form')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  // Create a new event or update an existing event.
  async function handleEventSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setAdminError('');
    setAdminMessage('');
    setAdminLoading(true);

    try {
      // Convert form values into the format expected by the backend.
      const eventData: EventInput = {
        ...eventForm,
        eventCode: eventForm.eventCode.trim(),
        name: eventForm.name.trim(),
        venue: eventForm.venue.trim(),
        category: eventForm.category.trim(),
        startsAt: new Date(eventForm.startsAt).toISOString(),
        ticketPrice: Number(eventForm.ticketPrice),
        seatsAvailable: Number(eventForm.seatsAvailable),
      };

      if (editingEventId !== null) {
        await updateEvent(editingEventId, eventData);
        setAdminMessage('Event updated successfully.');
      } else {
        await createEvent(eventData);
        setAdminMessage('Event created successfully.');
      }

      // Reset the form and refresh the event list.
      setEditingEventId(null);
      setEventForm(emptyEventForm);
      await loadEvents();
    } catch (error) {
      setAdminError(
        error instanceof Error ? error.message : 'Unable to save the event.'
      );
    } finally {
      setAdminLoading(false);
    }
  }

  // Delete an event after administrator confirmation.
  async function handleDeleteEvent(eventId: number) {
    const confirmed = window.confirm(
      'Are you sure you want to delete this event?'
    );

    if (!confirmed) return;

    setAdminError('');
    setAdminMessage('');
    setAdminLoading(true);

    try {
      await deleteEvent(eventId);

      setAdminMessage('Event deleted successfully.');

      if (editingEventId === eventId) {
        openCreateEventForm();
      }

      await loadEvents();
    } catch (error) {
      setAdminError(
        error instanceof Error ? error.message : 'Unable to delete the event.'
      );
    } finally {
      setAdminLoading(false);
    }
  }

  // Ask the administrator how many additional seats should be added.
  async function handleAddSeats(eventId: number) {
    const input = window.prompt('Enter the number of additional seats:');

    if (input === null) return;

    const additionalSeats = Number(input);

    if (!Number.isInteger(additionalSeats) || additionalSeats <= 0) {
      setAdminError('Please enter a valid whole number greater than zero.');
      return;
    }

    setAdminError('');
    setAdminMessage('');
    setAdminLoading(true);

    try {
      await addEventSeats(eventId, additionalSeats);

      setAdminMessage(`${additionalSeats} additional seats added successfully.`);
      await loadEvents();
    } catch (error) {
      setAdminError(
        error instanceof Error ? error.message : 'Unable to add seats.'
      );
    } finally {
      setAdminLoading(false);
    }
  }

  // Filter events by name, venue, category, and date.
  const filteredEvents = events.filter((event) => {
    const search = searchTerm.toLowerCase().trim();

    const matchesSearch =
      event.name.toLowerCase().includes(search) ||
      event.venue.toLowerCase().includes(search);

    const matchesCategory =
      selectedCategory === 'all' ||
      event.category.toLowerCase() === selectedCategory.toLowerCase();

    const matchesDate =
      !selectedDate || event.startsAt.slice(0, 10) === selectedDate;

    return matchesSearch && matchesCategory && matchesDate;
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">

      {/* Navigation bar. */}
      <nav className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4">

          <a href="#home" className="text-2xl font-extrabold tracking-tight text-blue-700">
            Event<span className="text-slate-900">Book.</span>
          </a>

          <div className="hidden items-center gap-8 font-medium text-slate-600 md:flex">
            <a href="#home" className="hover:text-blue-700">Home</a>
            <a href="#events" className="hover:text-blue-700">Events</a>
            <a href="#about" className="hover:text-blue-700">About</a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {authUser ? (
              <>
                <span className="hidden text-sm font-semibold text-slate-700 sm:inline">
                  Hi, {authUser.name}
                </span>

                {/* Only administrators can access event management. */}
                {authUser.role === 'admin' && (
                  <button
                    onClick={() => {
                      setAdminPanelOpen(!adminPanelOpen);
                      setAdminError('');
                      setAdminMessage('');
                    }}
                    className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800"
                  >
                    {adminPanelOpen ? 'Close Admin' : 'Admin Dashboard'}
                  </button>
                )}

                <button
                  onClick={openMyBookings}
                  className="rounded-lg border border-blue-700 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                >
                  My Bookings
                </button>

                <button
                  onClick={handleLogout}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-100"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => openAuth('login')}
                  className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:text-blue-700"
                >
                  Login
                </button>

                <button
                  onClick={() => openAuth('register')}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Register
                </button>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Homepage hero section. */}
      <header id="home" className="bg-gradient-to-r from-slate-950 via-blue-950 to-blue-800">
        <div className="mx-auto max-w-7xl px-5 py-24 text-center md:py-32">

          <p className="mb-4 text-sm font-bold uppercase tracking-[0.25em] text-blue-300">
            Discover. Book. Experience.
          </p>

          <h1 className="mx-auto max-w-4xl text-4xl font-extrabold leading-tight text-white md:text-6xl">
            Find Your Next Unforgettable Event
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-lg text-blue-100">
            Explore exciting events, discover new experiences and book your
            tickets with ease.
          </p>

          <a
            href="#events"
            className="mt-9 inline-block rounded-lg bg-white px-7 py-3 font-bold text-blue-800 shadow-lg hover:bg-blue-50"
          >
            Explore Events
          </a>
        </div>
      </header>

      {/* Administrator dashboard. This section is hidden from regular users. */}
      {authUser?.role === 'admin' && adminPanelOpen && (
        <section className="border-b border-slate-200 bg-indigo-50 py-12">
          <div className="mx-auto max-w-7xl px-5">

            <div className="mb-8">
              <p className="font-bold uppercase tracking-widest text-indigo-700">
                Administration
              </p>
              <h2 className="mt-2 text-3xl font-extrabold">
                Admin Dashboard
              </h2>
              <p className="mt-2 text-slate-600">
                Create, update, delete and manage event seat availability.
              </p>
            </div>

            {adminMessage && (
              <p className="mb-5 rounded-lg bg-green-100 p-4 text-sm font-medium text-green-800">
                {adminMessage}
              </p>
            )}

            {adminError && (
              <p className="mb-5 rounded-lg bg-red-100 p-4 text-sm font-medium text-red-700">
                {adminError}
              </p>
            )}

            {/* Event creation and editing form. */}
            <div id="admin-form" className="mb-10 rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-xl font-bold">
                  {editingEventId !== null ? 'Edit Event' : 'Create New Event'}
                </h3>

                {editingEventId !== null && (
                  <button
                    type="button"
                    onClick={openCreateEventForm}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-100"
                  >
                    Cancel Editing
                  </button>
                )}
              </div>

              <form onSubmit={handleEventSubmit} className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">

                <div>
                  <label className="mb-2 block text-sm font-semibold">Event Code</label>
                  <input
                    type="text"
                    value={eventForm.eventCode}
                    onChange={(e) => setEventForm({ ...eventForm, eventCode: e.target.value })}
                    required
                    maxLength={50}
                    placeholder="MUSIC-2027-002"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold">Event Name</label>
                  <input
                    type="text"
                    value={eventForm.name}
                    onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                    required
                    maxLength={150}
                    placeholder="Enter event name"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold">Venue</label>
                  <input
                    type="text"
                    value={eventForm.venue}
                    onChange={(e) => setEventForm({ ...eventForm, venue: e.target.value })}
                    required
                    maxLength={200}
                    placeholder="Enter event venue"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold">Category</label>
                  <input
                    type="text"
                    value={eventForm.category}
                    onChange={(e) => setEventForm({ ...eventForm, category: e.target.value })}
                    required
                    maxLength={100}
                    placeholder="Music, Technology, etc."
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold">Event Date and Time</label>
                  <input
                    type="datetime-local"
                    value={eventForm.startsAt}
                    onChange={(e) => setEventForm({ ...eventForm, startsAt: e.target.value })}
                    required
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold">Ticket Price (₹)</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={eventForm.ticketPrice || ''}
                    onChange={(e) => setEventForm({ ...eventForm, ticketPrice: Number(e.target.value) })}
                    required
                    placeholder="999"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold">Available Seats</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={eventForm.seatsAvailable}
                    onChange={(e) => setEventForm({ ...eventForm, seatsAvailable: Number(e.target.value) })}
                    required
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-indigo-600"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={adminLoading}
                    className="w-full rounded-lg bg-indigo-700 px-5 py-3 font-bold text-white hover:bg-indigo-800 disabled:opacity-60"
                  >
                    {adminLoading
                      ? 'Please wait...'
                      : editingEventId !== null
                        ? 'Save Changes'
                        : 'Create Event'}
                  </button>
                </div>
              </form>
            </div>

            {/* List all events with administrator actions. */}
            <div className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm">
              <h3 className="mb-5 text-xl font-bold">Manage Events</h3>

              {events.length === 0 ? (
                <p className="py-6 text-center text-slate-500">No events available to manage.</p>
              ) : (
                <div className="space-y-4">
                  {events.map((event) => (
                    <div
                      key={event.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 p-5 lg:flex-row lg:items-center"
                    >
                      <div>
                        <h4 className="font-bold text-slate-900">{event.name}</h4>
                        <p className="mt-1 text-sm text-slate-500">
                          {event.eventCode} · {event.category}
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          {event.venue} · {formatDate(event.startsAt)}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-indigo-700">
                          {formatPrice(event.ticketPrice)} · {event.seatsAvailable} seats available
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => openEditEventForm(event)}
                          disabled={adminLoading}
                          className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() => void handleAddSeats(event.id)}
                          disabled={adminLoading}
                          className="rounded-lg border border-green-300 px-3 py-2 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50"
                        >
                          Add Seats
                        </button>

                        <button
                          onClick={() => void handleDeleteEvent(event.id)}
                          disabled={adminLoading}
                          className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Upcoming events section. */}
      <main id="events" className="mx-auto max-w-7xl px-5 py-20">

        <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-bold uppercase tracking-widest text-blue-700">
              Don't miss out
            </p>

            <h2 className="mt-2 text-3xl font-extrabold md:text-4xl">
              Upcoming Events
            </h2>

            <p className="mt-3 text-slate-500">
              Find an event and make your next memory.
            </p>
          </div>

          <span className="rounded-full bg-blue-100 px-4 py-2 text-sm font-bold text-blue-800">
            {filteredEvents.length} Events Found
          </span>
        </div>

        {loading && (
          <p className="py-12 text-center text-slate-500">
            Loading events...
          </p>
        )}

        {eventError && (
          <p className="rounded-lg bg-red-50 p-4 text-center text-red-700">
            {eventError}
          </p>
        )}

        {!loading && !eventError && events.length === 0 && (
          <p className="py-12 text-center text-slate-500">
            No upcoming events are available right now.
          </p>
        )}

        {/* Search and filter controls for upcoming events. */}
        <div className="mb-8 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-3">
          <input
            type="text"
            placeholder="Search by event name or venue..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
          />

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
          >
            <option value="all">All Categories</option>
            <option value="Music">Music</option>
            <option value="Technology">Technology</option>
            <option value="Entertainment">Entertainment</option>
          </select>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
          />
        </div>

        {/* Event cards and no-results message. */}
        <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {!loading &&
          !eventError &&
          events.length > 0 &&
          filteredEvents.length === 0 ? (
            <p className="col-span-full rounded-xl border border-slate-200 bg-white py-12 text-center text-slate-500">
              No events match your search or filters. Try changing your filters.
            </p>
          ) : (
            filteredEvents.map((event) => {
              const unavailable =
                event.seatsAvailable <= 0 || isPastEvent(event.startsAt);

              return (
                <article
                  key={event.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl"
                >
                  <div className="flex h-44 items-center justify-center bg-gradient-to-br from-blue-900 to-indigo-600">
                    <span className="text-6xl">
                      {event.category.toLowerCase().includes('music')
                        ? '🎵'
                        : event.category.toLowerCase().includes('tech')
                          ? '💻'
                          : event.category.toLowerCase().includes('entertainment')
                            ? '🎭'
                            : '🎟️'}
                    </span>
                  </div>

                  <div className="p-6">
                    <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                      {event.category}
                    </span>

                    <h3 className="mt-4 text-xl font-bold">
                      {event.name}
                    </h3>

                    <div className="mt-4 space-y-2 text-sm text-slate-500">
                      <p>📍 {event.venue}</p>
                      <p>📅 {formatDate(event.startsAt)}</p>
                      <p>🎫 {event.seatsAvailable} seats available</p>
                    </div>

                    <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5">
                      <div>
                        <p className="text-xs text-slate-400">
                          Starting from
                        </p>

                        <p className="text-xl font-extrabold text-blue-700">
                          {formatPrice(event.ticketPrice)}
                        </p>
                      </div>

                      <button
                        disabled={unavailable}
                        onClick={() => openBooking(event)}
                        className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                      >
                        {unavailable ? 'Unavailable' : 'Book Now'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </main>

      {/* About section. */}
      <section id="about" className="bg-white py-16">
        <div className="mx-auto max-w-4xl px-5 text-center">
          <h2 className="text-3xl font-extrabold">
            About EventBook
          </h2>

          <p className="mt-5 leading-7 text-slate-600">
            EventBook makes discovering and booking events simple.
            Explore upcoming experiences and find events that match
            your interests. Our goal is to make every event experience
            easy and enjoyable.
          </p>
        </div>
      </section>

      {/* Footer. */}
      <footer className="bg-slate-950 py-8 text-center text-sm text-slate-400">
        <p>© 2026 EventBook. All rights reserved.</p>
      </footer>

      {/* Authentication popup. */}
      {(dialog === 'login' || dialog === 'register') && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setDialog(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-extrabold">
                  {dialog === 'login' ? 'Welcome Back!' : 'Create Account'}
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  {dialog === 'login'
                    ? 'Login to continue to EventBook.'
                    : 'Register to start exploring events.'}
                </p>
              </div>

              <button
                onClick={() => setDialog(null)}
                aria-label="Close popup"
                className="rounded-lg px-3 py-2 text-xl text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4">

              {dialog === 'register' && (
                <div>
                  <label className="mb-1 block text-sm font-semibold">
                    Full Name
                  </label>

                  <input
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Enter your name"
                    required
                    maxLength={100}
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-sm font-semibold">
                  Email Address
                </label>

                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="Enter your email"
                  required
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-semibold">
                  Password
                </label>

                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  required
                  minLength={8}
                  maxLength={128}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
                />

                {dialog === 'register' && (
                  <p className="mt-1 text-xs text-slate-400">
                    Password must contain at least 8 characters.
                  </p>
                )}
              </div>

              {authError && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-lg bg-blue-700 py-3 font-bold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {authLoading
                  ? 'Please wait...'
                  : dialog === 'login'
                    ? 'Login'
                    : 'Create Account'}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-slate-500">
              {dialog === 'login'
                ? "Don't have an account?"
                : 'Already have an account?'}{' '}

              <button
                onClick={() =>
                  openAuth(dialog === 'login' ? 'register' : 'login')
                }
                className="font-bold text-blue-700 hover:underline"
              >
                {dialog === 'login' ? 'Register' : 'Login'}
              </button>
            </p>
          </div>
        </div>
      )}

      {/* Ticket booking popup. */}
      {dialog === 'booking' && selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setDialog(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-6 flex items-center justify-between">
              <h2 className="text-2xl font-extrabold">
                Book Your Tickets
              </h2>

              <button
                onClick={() => setDialog(null)}
                aria-label="Close booking popup"
                className="rounded-lg px-3 py-2 text-xl text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <div className="rounded-xl bg-blue-50 p-4">
              <h3 className="text-lg font-bold text-blue-950">
                {selectedEvent.name}
              </h3>

              <p className="mt-2 text-sm text-slate-600">
                📍 {selectedEvent.venue}
              </p>

              <p className="mt-1 text-sm text-slate-600">
                📅 {formatDate(selectedEvent.startsAt)}
              </p>

              <p className="mt-1 text-sm text-slate-600">
                🎫 {selectedEvent.seatsAvailable} seats available
              </p>
            </div>

            <form onSubmit={handleBookingSubmit} className="mt-6 space-y-5">
              <div>
                <label className="mb-2 block text-sm font-semibold">
                  Number of Tickets
                </label>

                <input
                  type="number"
                  min={1}
                  max={selectedEvent.seatsAvailable}
                  value={ticketQuantity}
                  onChange={(event) =>
                    setTicketQuantity(
                      Math.max(1, Math.min(
                        selectedEvent.seatsAvailable,
                        Number(event.target.value) || 1
                      ))
                    )
                  }
                  required
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-4">
                <div>
                  <p className="text-sm text-slate-500">Price per ticket</p>
                  <p className="font-semibold">
                    {formatPrice(selectedEvent.ticketPrice)}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-sm text-slate-500">Total amount</p>
                  <p className="text-2xl font-extrabold text-blue-700">
                    {formatPrice(totalPrice)}
                  </p>
                </div>
              </div>

              {bookingError && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {bookingError}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  bookingLoading ||
                  ticketQuantity < 1 ||
                  ticketQuantity > selectedEvent.seatsAvailable
                }
                className="w-full rounded-lg bg-blue-700 py-3 font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {bookingLoading ? 'Processing...' : 'Confirm Booking'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* My Bookings popup. */}
      {dialog === 'bookings' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setDialog(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-extrabold">
                  My Bookings
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  View and manage your event tickets.
                </p>
              </div>

              <button
                onClick={() => setDialog(null)}
                aria-label="Close bookings"
                className="rounded-lg px-3 py-2 text-xl text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            {bookingsLoading && (
              <p className="py-8 text-center text-slate-500">
                Loading your bookings...
              </p>
            )}

            {bookingsError && (
              <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {bookingsError}
              </p>
            )}

            {bookingMessage && (
              <p className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">
                {bookingMessage}
              </p>
            )}

            {!bookingsLoading &&
              !bookingsError &&
              bookings.length === 0 && (
                <p className="py-8 text-center text-slate-500">
                  You haven't booked any tickets yet.
                </p>
              )}

            <div className="space-y-4">
              {bookings.map((booking) => (
                <div
                  key={booking.id}
                  className="rounded-xl border border-slate-200 p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold">
                        {booking.eventName || `Event #${booking.eventId}`}
                      </h3>

                      <p className="mt-1 text-sm text-slate-500">
                        📍 {booking.venue || 'Venue unavailable'}
                      </p>

                      {booking.startsAt && (
                        <p className="mt-1 text-sm text-slate-500">
                          📅 {formatDate(booking.startsAt)}
                        </p>
                      )}
                    </div>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        booking.status === 'confirmed'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {booking.status.toUpperCase()}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <div className="text-sm text-slate-600">
                      <p>Tickets: {booking.tickets}</p>
                      <p className="mt-1 font-bold text-slate-900">
                        Total: {formatPrice(booking.totalPrice)}
                      </p>
                    </div>

                    {booking.status === 'confirmed' && (
                      <button
                        onClick={() => handleCancelBooking(booking.id)}
                        className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                      >
                        Cancel Booking
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
