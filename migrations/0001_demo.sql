CREATE TABLE guests (
 business TEXT NOT NULL, guest TEXT NOT NULL, session TEXT NOT NULL UNIQUE,
 PRIMARY KEY (business,guest)
);
CREATE TABLE chats (
 business TEXT NOT NULL, guest TEXT NOT NULL, chat TEXT NOT NULL, title TEXT NOT NULL,
 PRIMARY KEY (business,chat), UNIQUE (business,guest,chat),
 FOREIGN KEY (business,guest) REFERENCES guests
);
CREATE TABLE units (
 business TEXT NOT NULL, unit TEXT NOT NULL, capacity INTEGER NOT NULL,
 nightly INTEGER NOT NULL, currency TEXT NOT NULL,
 PRIMARY KEY (business,unit)
);
INSERT INTO units VALUES ('demo','Studio',2,95000,'ZAR'),
 ('demo','Cottage',4,160000,'ZAR'), ('demo','Lodge',8,290000,'ZAR');
CREATE TABLE reservations (
 id TEXT PRIMARY KEY, business TEXT NOT NULL, guest TEXT NOT NULL, chat TEXT NOT NULL,
 unit TEXT NOT NULL, arrival TEXT NOT NULL, departure TEXT NOT NULL, party INTEGER NOT NULL,
 total INTEGER NOT NULL, currency TEXT NOT NULL, approval TEXT UNIQUE,
 status TEXT NOT NULL CHECK(status IN ('pending_approval','processing','confirmed','cancelled','superseded')),
 FOREIGN KEY (business,guest,chat) REFERENCES chats(business,guest,chat),
 FOREIGN KEY (business,unit) REFERENCES units
);
CREATE INDEX inventory ON reservations(business,unit,status,arrival,departure);
CREATE INDEX stays ON reservations(business,guest);
