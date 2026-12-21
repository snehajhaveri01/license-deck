-- Distinguish fictional seed slots from the real office schedule in the UI.
ALTER TABLE exam_slots
  ADD COLUMN is_demo BOOLEAN NOT NULL DEFAULT FALSE;
