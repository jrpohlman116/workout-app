/*
  Warm-up settings and bar weight.

  - `bar_weight_lb` / `bar_weight_kg`: the lifter's bar, per unit.
  - `warmup_settings` (jsonb): { preset, start: { lb: {lift: weight}, kg: {...} }, walkout }.
    Empty means the defaults: Standard preset, default start weights, walk-out off.
*/
ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS bar_weight_lb numeric NOT NULL DEFAULT 45 CHECK (bar_weight_lb IN (45, 35)),
  ADD COLUMN IF NOT EXISTS bar_weight_kg numeric NOT NULL DEFAULT 20 CHECK (bar_weight_kg IN (20, 15)),
  ADD COLUMN IF NOT EXISTS warmup_settings jsonb NOT NULL DEFAULT '{}'::jsonb;
