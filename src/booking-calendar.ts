import type { Booking } from "./booking.ts";
import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

const stay = z.object({
  checkIn: z.iso.date(),
  checkOut: z.iso.date(),
  guests: z.number().int().positive(),
});
export const availability = stay.partial({ guests: true });
export const booking = stay.extend({ unitId: z.enum(["studio", "cottage"]) });

export function validate({ checkIn, checkOut }: z.infer<typeof availability>) {
  if (checkIn < new Date().toISOString().slice(0, 10))
    return "Check-in is in the past.";
  if (checkOut <= checkIn) return "Check-out must be after check-in.";
}

// A guest can arrive on the previous guest's checkout day.
const available = `
  maxGuests >= ? AND NOT EXISTS (
    SELECT 1 FROM bookings
    WHERE unitId = units.id AND checkIn < ? AND checkOut > ?
      AND (status = 'confirmed' OR (status = 'pending' AND (
        decision = 'approve' OR (decision IS NULL AND expiresAt > unixepoch())
      )))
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
    // Older rows represent confirmed reservations.
    const columns = this.sql.exec("PRAGMA table_info(bookings)").toArray();
    for (const [name, type] of Object.entries({
      guestId: "TEXT",
      status: "TEXT NOT NULL DEFAULT 'confirmed'",
      expiresAt: "INTEGER",
      decision: "TEXT",
      createdAt: "INTEGER",
      updatedAt: "INTEGER",
    })) {
      if (!columns.some((column) => column.name === name))
        this.sql.exec(`ALTER TABLE bookings ADD COLUMN ${name} ${type}`);
    }
  }

  listBookings(guestId: string, id: string | null = null) {
    return this.sql
      .exec<Booking>(
        `
      SELECT b.id, unitId, name, checkIn, checkOut, guests, expiresAt,
        CASE WHEN status = 'pending' AND expiresAt <= unixepoch() AND decision IS NULL
          THEN 'expired' ELSE status END AS status
      FROM bookings b JOIN units u ON u.id = b.unitId
      WHERE guestId = ? AND (? IS NULL OR b.id = ?) ORDER BY b.rowid DESC`,
        guestId,
        id,
        id,
      )
      .toArray();
  }

  request(guestId: string, id: string, input: z.infer<typeof booking>) {
    const { unitId, guests, checkIn, checkOut } = booking.parse(input);
    this.sql.exec(
      `INSERT OR IGNORE INTO bookings
      (id, guestId, unitId, guests, checkIn, checkOut, status, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, 'requested', unixepoch(), unixepoch())`,
      id,
      guestId,
      unitId,
      guests,
      checkIn,
      checkOut,
    );
    const [row] = this.listBookings(guestId, id);
    if (
      row &&
      row.unitId === unitId &&
      row.guests === guests &&
      row.checkIn === checkIn &&
      row.checkOut === checkOut
    )
      return row;
    return null;
  }

  hold(guestId: string, id: string) {
    const [row] = this.listBookings(guestId, id);
    if (row.status !== "requested") return row;
    const { units } = this.checkAvailability(row);
    const free = units?.some((unit) => unit.id === row.unitId);
    // No await between the availability check and write in this single calendar.
    this.sql.exec(
      `UPDATE bookings SET status = ?, expiresAt = ?, updatedAt = unixepoch()
      WHERE id = ?`,
      free ? "pending" : "unavailable",
      free ? Math.floor(Date.now() / 1000) + 300 : null,
      id,
    );
    return this.listBookings(guestId, id)[0];
  }

  decide(guestId: string, id: string, decision: "approve" | "decline") {
    // Persist the first decision before signalling. A lost signal can be retried.
    return (
      this.sql.exec(
        `UPDATE bookings SET decision = ?, updatedAt = unixepoch()
      WHERE guestId = ? AND id = ? AND status = 'pending' AND expiresAt > unixepoch()
      AND (decision IS NULL OR decision = ?)`,
        decision,
        guestId,
        id,
        decision,
      ).rowsWritten > 0
    );
  }

  resolve(guestId: string, id: string) {
    this.sql.exec(
      `UPDATE bookings SET status = CASE decision
      WHEN 'approve' THEN 'confirmed' WHEN 'decline' THEN 'declined' ELSE 'expired' END,
      updatedAt = unixepoch() WHERE id = ? AND guestId = ? AND status = 'pending'
      AND (decision IS NOT NULL OR expiresAt <= unixepoch())`,
      id,
      guestId,
    );
    const [row] = this.listBookings(guestId, id);
    if (row.status === "pending") throw new Error("Decision still pending");
    return row;
  }

  listUnits() {
    return this.sql.exec("SELECT * FROM units ORDER BY maxGuests").toArray();
  }

  checkAvailability(input: z.infer<typeof availability>) {
    const { guests, checkOut, checkIn } = availability.parse(input);
    const error = validate(input);
    if (error) return { error };
    const units = this.sql
      .exec(
        `SELECT * FROM units WHERE ${available} ORDER BY maxGuests`,
        guests ?? 0,
        checkOut,
        checkIn,
      )
      .toArray();
    return { units };
  }
}
