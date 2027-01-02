-- Scoring an interview: only the overall score is needed (Ghulam, 2 Jan 2027).
alter table public.app_hiring_interviews alter column verdict drop not null;
