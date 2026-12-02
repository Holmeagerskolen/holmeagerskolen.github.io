# holmeagerskolen.github.io

## Ratings in Fællesrummet

Before deploying the rating-enabled game files, run `supabase/ratings.sql` in
the Supabase SQL Editor for the Fællesrummet project. The existing
`gangeklar_matches` and `chess_rooms` tables, along with
`chess_clock_view(chess_rooms)`, must already exist. This migration creates
separate Elo ratings for Gangeklar and chess and records rated results.

Run `supabase/trophies.sql` after `supabase/ratings.sql` to enable the account
trophy room and its rating milestones.