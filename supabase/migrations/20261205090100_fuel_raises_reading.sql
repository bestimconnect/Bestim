-- NEW-17 (Q158): a fuel fill-up with a higher km raises the car's reading, like a visit does. Up only (Q101).
-- A trigger, so the fuel form, voice "save all" and older app builds all get it. Invoker rights: RLS still applies.
create or replace function public.fuel_raises_reading() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.vehicles set current_odometer = new.odometer_reading
   where id = new.vehicle_id and current_odometer < new.odometer_reading;
  return null;
end $$;
revoke execute on function public.fuel_raises_reading() from public, anon, authenticated;

create trigger expenses_fuel_reading after insert or update of odometer_reading on public.expenses
  for each row when (new.category = 'fuel' and new.odometer_reading is not null)
  execute function public.fuel_raises_reading();
