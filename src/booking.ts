export type Booking = {
  id: string;
  unitId: string;
  name: string;
  guests: number;
  checkIn: string;
  checkOut: string;
  expiresAt: number | null;
  status:
    | "requested"
    | "pending"
    | "confirmed"
    | "declined"
    | "expired"
    | "unavailable";
};
