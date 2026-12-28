import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

export const stay = z.object({
  checkIn: z.iso.date(),
  checkOut: z.iso.date(),
  guests: z.number().int().positive(),
});
export const booking = stay.extend({ unitId: z.string() });

function validate({ checkIn, checkOut }: z.infer<typeof stay>) {
  if (checkIn < new Date().toISOString().slice(0, 10))
    return "Check-in is in the past.";
  if (checkOut <= checkIn) return "Check-out must be after check-in.";
}

// A guest can arrive on the previous guest's checkout day.
const available = `
  maxGuests >= ? AND NOT EXISTS (
    SELECT 1 FROM bookings
    WHERE unitId = units.id AND checkIn < ? AND checkOut > ?
  )`;

export class BookingCalendar extends DurableObject {
  private sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS units (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, maxGuests INTEGER NOT NULL
      );
      INSERT OR IGNORE INTO units VALUES
        ('studio', 'Garden Studio', 2), ('cottage', 'Family Cottage', 4);
      CREATE TABLE IF NOT EXISTS bookings (
        id TEXT PRIMARY KEY, unitId TEXT NOT NULL REFERENCES units(id),
        checkIn TEXT NOT NULL, checkOut TEXT NOT NULL, guests INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS stays ON bookings(unitId, checkIn, checkOut);
    `);
    // Existing demo reservations predate guest IDs.
    if (
      !this.sql
        .exec("PRAGMA table_info(bookings)")
        .toArray()
        .some((column) => column.name === "guestId")
    )
      this.sql.exec("ALTER TABLE bookings ADD COLUMN guestId TEXT");
  }

  listBookings(guestId: string) {
    return this.sql
      .exec(
        `
      SELECT b.id, unitId, name, checkIn, checkOut, guests
      FROM bookings b JOIN units u ON u.id = b.unitId
      WHERE guestId = ? ORDER BY b.rowid DESC`,
        guestId,
      )
      .toArray();
  }

  listUnits() {
    return this.sql.exec("SELECT * FROM units ORDER BY maxGuests").toArray();
  }

  checkAvailability(input: z.infer<typeof stay>) {
    const { guests, checkOut, checkIn } = stay.parse(input);
    const error = validate(input);
    if (error) return { error };
    const units = this.sql
      .exec(
        `SELECT * FROM units WHERE ${available} ORDER BY maxGuests`,
        guests,
        checkOut,
        checkIn,
      )
      .toArray();
    return { units };
  }

  createBooking(guestId: string, input: z.infer<typeof booking>) {
    const { unitId, guests, checkOut, checkIn } = booking.parse(input);
    const error = validate(input);
    if (error) return { error };
    // Recheck and reserve in a single statement, even if another chat booked first.
    const [reservation] = this.sql
      .exec(
        `INSERT INTO bookings (guestId, id, unitId, checkIn, checkOut, guests)
       SELECT ?, ?, id, ?, ?, ? FROM units WHERE id = ? AND ${available}
       RETURNING id, unitId, checkIn, checkOut, guests`,
        guestId,
        crypto.randomUUID(),
        checkIn,
        checkOut,
        guests,
        unitId,
        guests,
        checkOut,
        checkIn,
      )
      .toArray();
    return reservation
      ? { reservation }
      : { error: "Unit unavailable for this stay." };
  }
}
