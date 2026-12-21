-- Drop the pre-category cash movement overloads left behind when the 7-argument
-- versions were added.
drop function if exists public.record_pos_cash_movement(uuid, text, numeric, text, text);
drop function if exists public.pos_record_cash_movement(text, uuid, text, numeric, text, text);
