# holmeagerskolen.github.io

## Ratings in Fællesrummet

Before deploying the rating-enabled game files, run `supabase/ratings.sql` in
the Supabase SQL Editor for the Fællesrummet project. The existing
`gangeklar_matches` and `chess_rooms` tables, along with
`chess_clock_view(chess_rooms)`, must already exist. This migration creates
separate Elo ratings for Gangeklar and chess and records rated results.

Run `supabase/trophies.sql` after `supabase/ratings.sql` to enable the account
trophy room and its rating milestones.

## Barbaras hjørne

Barbakooma starts with small numbers, increases its number ranges after 10
correct answers and every 20 thereafter, and caps all displayed numbers at 99. It keeps separate
local records. Gangebara selects every multiplication table from 1
through the chosen number, with its own local statistics. Neither game changes
the corresponding standard game's records or leaderboard.

Minusspil lays out non-negative subtraction problems up to four digits. Players
can borrow one place at a time, enter their own numbers or generate a problem,
and check answers entered in aligned place-value columns. Leading positions in
the subtrahend remain blank.

Plusspil uses the same aligned columns for addition, including numbers with up
to four integer digits and two decimal places. Players can toggle carry marks,
enter their own numbers or generate whole-number problems, and check their
answers. Decimal answers fill every displayed decimal place.

Divisionsspil accepts exact division problems with a dividend from 0 to 9999
and a divisor from 1 to 99. It checks each quotient digit as it is entered,
including leading zeroes, and shows nonzero remainders above the next digit.

Gangespil orders the larger factor first and guides players through partial
products, carry marks and place-value zeroes before they enter the final sum.
All rows are visible from the start; carry marks appear automatically as
players add the partial products from right to left, including higher carries
for three or more rows. Each result digit is entered in its own field.
It accepts non-negative whole-number factors of up to four digits each.

All four arithmetic games start with a randomly generated problem and provide
another when the player chooses a new problem. Their instructions are available
from the information icon next to each game's title.