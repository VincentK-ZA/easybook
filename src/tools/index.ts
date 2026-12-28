import type { BookingCalendar } from "../booking-calendar.ts";
import { listUnits } from "./list-units.ts";
import { checkAvailability } from "./check-availability.ts";
import { bookingRequest } from "./request-booking.ts";
import { listBookings } from "./list-bookings.ts";

export type Calendar = DurableObjectStub<BookingCalendar>;

export function bookingTools(ctx: DurableObjectState, chat: string) {
  const calendar = ctx.exports.BookingCalendar.getByName("easybook");
  const guestId = chat.split(":")[0];
  return {
    listUnits: listUnits(calendar),
    checkAvailability: checkAvailability(calendar),
    requestBooking: {
      ...bookingRequest(ctx, guestId, chat),
      recovery: "rerun" as const,
    },
    listBookings: listBookings(calendar, guestId),
  };
}
