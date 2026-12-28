import type { BookingCalendar } from "../booking-calendar.ts";
import { listUnits } from "./list-units.ts";
import { checkAvailability } from "./check-availability.ts";
import { createBooking } from "./create-booking.ts";
import { listBookings } from "./list-bookings.ts";

export type Calendar = DurableObjectStub<BookingCalendar>;

export function bookingTools(calendar: Calendar, guestId: string) {
  return {
    listUnits: listUnits(calendar),
    checkAvailability: checkAvailability(calendar),
    createBooking: createBooking(calendar, guestId),
    listBookings: listBookings(calendar, guestId),
  };
}
