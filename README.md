# holmeagerskolen.github.io

## Ratings in Fællesrummet

Before deploying the rating-enabled game files, run `supabase/ratings.sql` in
the Supabase SQL Editor for the Fællesrummet project. The existing
`gangeklar_matches` and `chess_rooms` tables must already be installed from
`multiplayer.sql` and `chess.sql`. This migration creates separate Elo ratings
for Gangeklar and chess and records rated results.