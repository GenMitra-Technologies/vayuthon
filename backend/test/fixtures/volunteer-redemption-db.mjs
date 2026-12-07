export const pass = '09a37233-213a-469d-8190-e1f200000001';
export const validClaim = `SELECT public.redeem_volunteer_item('fixture','${pass}','swag');`;
export const schema = `
  CREATE TABLE public.event_config(edition_slug text PRIMARY KEY, status text NOT NULL, redemption_items jsonb NOT NULL);
  CREATE TABLE public.teams(id uuid PRIMARY KEY, team_name text, status text, edition_slug text, registration_plan text, registration_plan_id text);
  CREATE TABLE public.participants(id uuid PRIMARY KEY, name text, team_id uuid, edition_slug text, checkin_token uuid UNIQUE);
  CREATE TABLE public.participant_redemptions(participant_id uuid, squad_id uuid, edition_slug text, item_type text,
    volunteer_id uuid, notes text, redeemed_at timestamptz NOT NULL DEFAULT now());
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_config, public.teams, public.participants, public.participant_redemptions TO service_role;
  INSERT INTO public.event_config VALUES ('fixture','FLOOR_EVALUATION', '[
    {"key":"swag","label":"Fixture Swag","category":"swag","maxCount":1,"isActive":true},
    {"key":"meal","label":"Fixture Meal","category":"meal","maxCount":1,"isActive":true},
    {"key":"disabled","label":"Fixture Disabled","category":"swag","isActive":false}
  ]');
  INSERT INTO public.teams VALUES ('09a37233-213a-469d-8190-e1f200000003','Fixture Squad','confirmed','fixture','team_pass','team_pass');
  INSERT INTO public.participants VALUES ('09a37233-213a-469d-8190-e1f200000004','Fixture Student','09a37233-213a-469d-8190-e1f200000003','fixture','${pass}');
`;
