create index if not exists consents_client_idx on public.consents(client_id, purpose);
create index if not exists pauses_client_idx on public.pauses(client_id, starts_on);
create index if not exists data_requests_client_idx on public.data_requests(client_id);
create index if not exists enrolments_coach_idx on public.enrolments(coach_id, status);
create index if not exists enrolments_client_idx on public.enrolments(client_id);
create index if not exists plans_client_idx on public.plans(client_id, week_start);
create index if not exists plan_meals_recipe_idx on public.plan_meals(recipe_id);
create index if not exists recipe_ingredients_food_idx on public.recipe_ingredients(food_id);
create index if not exists movement_logs_activity_idx on public.movement_logs(activity_code);
