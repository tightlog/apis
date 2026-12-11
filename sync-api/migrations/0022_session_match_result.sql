ALTER TABLE sessions ADD COLUMN competition_id TEXT;
ALTER TABLE sessions ADD COLUMN section TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN match_total_kg REAL;
ALTER TABLE sessions ADD COLUMN match_rank INTEGER;
ALTER TABLE sessions ADD COLUMN match_section_rank INTEGER;
ALTER TABLE sessions ADD COLUMN match_field_size INTEGER;
ALTER TABLE sessions ADD COLUMN match_dnw INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN match_points REAL;
