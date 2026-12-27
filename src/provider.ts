export type Owner = { business: string; guest: string; chat: string };
export type Stay = { arrival: string; departure: string; party: number };
export type Quote = Stay & { unit: string; currency: string; total: number; id: string };
export type Reservation = Quote &
  Owner & {
    status: "pending_approval" | "processing" | "confirmed" | "cancelled" | "superseded";
    approval: string | null;
  };

export interface Provider {
  quotes(stay: Stay): Promise<Quote[]>;
  create(quote: Quote): Promise<Reservation>;
  list(): Promise<Reservation[]>;
  cancel(id: string): Promise<Reservation | null>;
  settle(id: string): Promise<Reservation["status"] | undefined>;
}

export function stayError({ arrival, departure, party }: Stay) {
  const date = (s: string) =>
    typeof s === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s);
  if (!date(arrival)) return "arrival must be a valid YYYY-MM-DD date";
  if (!date(departure)) return "departure must be a valid YYYY-MM-DD date";
  const today = new Date().toISOString().slice(0, 10);
  if (arrival < today) return `arrival must be on or after ${today} UTC`;
  if (departure <= arrival) return "departure must be after arrival";
  if (!Number.isSafeInteger(party) || party <= 0) return "party must be a positive integer";
}

export function validStay(stay: Stay) {
  return !stayError(stay);
}

// Checkout is exclusive. Repeat the inventory predicate inside the atomic write.
const available = `NOT EXISTS (SELECT 1 FROM reservations r
  WHERE r.business=u.business AND r.unit=u.unit AND r.status='confirmed'
  AND r.arrival < ?3 AND r.departure > ?2)`;

export function provider(db: D1Database, owner: Owner): Provider {
  const { business, guest, chat } = owner;
  const find = (id: string) =>
    db
      .prepare("SELECT * FROM reservations WHERE business=? AND guest=? AND id=?")
      .bind(business, guest, id)
      .first<Reservation>();

  return {
    async quotes(stay) {
      if (!validStay(stay)) return [];
      const { arrival, departure, party } = stay;
      const rows = await db
        .prepare(
          `SELECT unit,currency,
        CAST(julianday(?3)-julianday(?2) AS INTEGER)*nightly AS total
        FROM units u WHERE business=?1 AND capacity>=?4 AND ${available} ORDER BY total`,
        )
        .bind(business, arrival, departure, party)
        .all<Pick<Quote, "unit" | "currency" | "total">>();
      return rows.results.map((row) => ({
        ...row,
        arrival,
        departure,
        party,
        id: crypto.randomUUID(),
      }));
    },
    async create(q) {
      if (!validStay(q)) throw Error("Invalid stay");
      await db
        .prepare(
          `INSERT INTO reservations
        (id,business,guest,chat,unit,arrival,departure,party,total,currency,approval,status)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
        )
        .bind(
          q.id,
          business,
          guest,
          chat,
          q.unit,
          q.arrival,
          q.departure,
          q.party,
          q.total,
          q.currency,
          q.party >= 6 ? crypto.randomUUID() : null,
          q.party >= 6 ? "pending_approval" : "processing",
        )
        .run();
      const row = await find(q.id);
      if (!row || row.chat !== chat) throw Error("Unknown stay");
      return row;
    },
    async list() {
      return (
        await db
          .prepare("SELECT * FROM reservations WHERE business=? AND guest=? ORDER BY rowid DESC")
          .bind(business, guest)
          .all<Reservation>()
      ).results;
    },
    async cancel(id) {
      await db
        .prepare(
          `UPDATE reservations SET status='cancelled'
        WHERE business=? AND guest=? AND id=? AND status='confirmed'`,
        )
        .bind(business, guest, id)
        .run();
      return find(id);
    },
    async settle(id) {
      const q = await find(id);
      if (!q || q.chat !== chat) return;
      if (q.status !== "processing") return q.status;
      const result = await db
        .prepare(
          `UPDATE reservations SET status=CASE WHEN EXISTS (
        SELECT 1 FROM units u WHERE u.business=?1 AND u.unit=?4 AND u.capacity>=?5
        AND ?2>=date('now') AND u.currency=?6 AND u.nightly*(julianday(?3)-julianday(?2))=?7
        AND ${available}) THEN 'confirmed' ELSE 'superseded' END
        WHERE business=?1 AND guest=?8 AND chat=?9 AND id=?10 AND status='processing' RETURNING status`,
        )
        .bind(
          business,
          q.arrival,
          q.departure,
          q.unit,
          q.party,
          q.currency,
          q.total,
          guest,
          chat,
          id,
        )
        .first<Pick<Reservation, "status">>();
      return result?.status;
    },
  };
}
