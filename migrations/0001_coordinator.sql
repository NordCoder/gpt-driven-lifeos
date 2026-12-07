CREATE TABLE telegram_gate (
  slot INTEGER PRIMARY KEY CHECK (slot = 1),
  generation INTEGER NOT NULL CHECK (generation > 0),
  owner TEXT
) STRICT;
INSERT INTO telegram_gate(slot,generation,owner) VALUES (1,1,NULL);
