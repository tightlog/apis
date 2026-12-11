ALTER TABLE spots ADD COLUMN gauge_id TEXT;
ALTER TABLE spots ADD COLUMN gauge_name TEXT;
ALTER TABLE spots ADD COLUMN alert_above_m REAL;
ALTER TABLE spots ADD COLUMN alert_below_m REAL;
ALTER TABLE catches ADD COLUMN river_level_m REAL;
ALTER TABLE catches ADD COLUMN river_trend TEXT;
ALTER TABLE sessions ADD COLUMN river_level_m REAL;
ALTER TABLE sessions ADD COLUMN river_trend TEXT;
