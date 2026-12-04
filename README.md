# holmeagerskolen.github.io

The Fællesrummet home page uses original pixel-art rooms for desktop and mobile,
with Santa and a CSS-animated fireplace. The fire stays still when reduced
motion is requested, and Barbara's theme retains its own appearance.

## Ratings in Fællesrummet

Before deploying the rating-enabled game files, run `supabase/ratings.sql` in
the Supabase SQL Editor for the Fællesrummet project. The existing
`gangeklar_matches` and `chess_rooms` tables, along with
`chess_clock_view(chess_rooms)`, must already exist. This migration creates
separate Elo ratings for Gangeklar and chess and records rated results.

Run `supabase/gangeklar_forfeit.sql` after `supabase/ratings.sql` to enable
Gangeklar forfeits and late-join protection, when no rounds are in progress.
Players who leave a started round
are rated as losses when the round ends; late joiners cannot lose rating in
that round. Disconnected players are removed after 20 seconds without a
heartbeat, using a five-second `pg_cron` job as a fallback.

The Gangeklar page lists its multiplication games; the existing Tabelspil,
including its statistics and duel, remains available through the game card.
Links to `#spil`, `#statistik` and `#duel` continue to open those views.
Tabeltræning practices a selected table from 1 to 10 times the chosen number.
The multiplication stays visible while the result fades by four percentage
points per correct answer and becomes ten points more visible for each five
seconds without an answer. A candy-cane bar shows the remaining time. Practice
continues when the result is invisible.

Run `supabase/gangeklar_round_choice.sql` after `supabase/gangeklar_forfeit.sql`
and deploy the updated duel client at the same time. After a completed round,
players may leave without an additional rating loss; the next round starts only
when at least two remaining players have all chosen to continue.

Run `supabase/divisionsdyst.sql` after `supabase/gangeklar_round_choice.sql`
and before publishing Divisionsdysten. The migration keeps existing Gangeklar
rooms, adds separately listed division rooms and ratings, and creates a separate
solo leaderboard. Run `supabase/test_divisionsdyst.sql` to verify room isolation,
division answers, live progress, and rating.

Run `supabase/table_practice_trophy.sql` before publishing Tabelmesteren.
The migration stores mastery for each table on the player account.

Run `supabase/expedition_trophy.sql` before publishing The Expedition trophy.

Run `supabase/trophies.sql` after `supabase/ratings.sql` to enable the account
trophy room and its rating milestones.

Run `supabase/barbara_unicorn_trophy.sql` before deploying the unicorn trophy.
It is stored per account and is absent from the trophy room until unlocked.

Run `supabase/hundred_scores_and_trophy.sql` before deploying the 1–100
leaderboard. It stores each signed-in player's fastest successful time and
awards the 1–100 trophy for a completion under five minutes. Earlier versions
did not save 1–100 results, so previous completions cannot be recovered.

## De 4 regnearter and Barbaras hjørne

The four arithmetic games are available from De 4 regnearter in the main menu
with the standard Fællesrummet appearance, and also from Barbaras hjørne with
its pink theme. Both entrances use the same games.

Barbakooma starts with small numbers, increases its number ranges after 10
correct answers and every 20 thereafter, and caps all displayed numbers at 99. It keeps separate
local records. Gangebara selects every multiplication table from 1
through the chosen number, with its own local statistics. Neither game changes
the corresponding standard game's records or leaderboard.

Minusspil lays out non-negative subtraction problems up to four digits. Players
can borrow one place at a time and click again to undo a loan, enter their own numbers or generate a problem,
and check answers entered in aligned place-value columns. Leading positions in
the subtrahend remain blank.

Plusspil uses the same aligned columns for addition, including numbers with up
to four integer digits and two decimal places. Players can toggle carry marks,
enter their own numbers or generate whole-number problems, and check their
answers. In both plus and minus, answer entry starts in the rightmost column
and moves left. Decimal answers fill every displayed decimal place.

Divisionsspil accepts exact division problems with a dividend from 0 to 9999
and a divisor from 1 to 99. It checks each quotient digit as it is entered,
including leading zeroes, and shows nonzero remainders above the next digit. The
answer field fits all digits in the current problem.

Gangespil orders the larger factor first and guides players through partial
products, carry marks and place-value zeroes before they enter the final sum.
All rows are visible from the start; carry marks appear automatically as
players add the partial products from right to left, including higher carries
for three or more rows. Each result digit is entered in its own field.
It accepts non-negative whole-number factors of up to four digits each.

All four arithmetic games start with a randomly generated problem and provide
another when the player chooses a new problem. Their instructions are available
from the information icon next to each game's title.