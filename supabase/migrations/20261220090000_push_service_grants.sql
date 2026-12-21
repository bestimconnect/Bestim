-- Push never reached a phone: the dashboard's server (service role) could not read profiles, so every send stopped
-- after saving the message ("Push sent 0"). The same gap made the "is this user an admin?" guard always say no.
grant select on public.profiles, public.admins to service_role;
