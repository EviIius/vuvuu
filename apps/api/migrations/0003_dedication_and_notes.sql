-- Optional gathering gift dedication fields and back-of-print personal notes.
-- All columns are nullable so historical globes and memories remain 100% compatible.
ALTER TABLE events ADD COLUMN gift_recipient TEXT;
ALTER TABLE events ADD COLUMN gift_message TEXT;
ALTER TABLE events ADD COLUMN gift_signature TEXT;
ALTER TABLE memories ADD COLUMN note TEXT;
