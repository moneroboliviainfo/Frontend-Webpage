/**
 * The Christmas gift card campaign window.
 *
 * Written as UTC instants with Bolivia's offset applied by hand (`-04:00`),
 * not as local dates: a visitor in another timezone — or a phone with the
 * wrong clock region — must still see the campaign open and close at the same
 * moment as everyone else. Bolivia has no daylight saving, so the offset is
 * fixed all year and this stays correct.
 *
 * These are **hardcoded on purpose**: the countdown is a marketing device for
 * this one campaign. What actually gates selling is the backend
 * (`giftCardsEnabled` plus each type's `saleStartDate`/`saleEndDate`), so if
 * the two ever disagree the backend wins and the page simply shows no types.
 */

/**
 * 18 December 2026, 00:00 in Bolivia. Sales open.
 *
 * TEMPORARY — brought forward to 16/12 17:30 so the team can run a live
 * purchase test. **Put the 18th back before this ships**: the line below is
 * the real one.
 *
 * export const CAMPAIGN_OPENS_AT = Date.parse('2026-12-18T00:00:00-04:00');
 */
export const CAMPAIGN_OPENS_AT = Date.parse('2026-12-16T17:30:00-04:00');

/**
 * 21 December 2026, 00:00 in Bolivia — the instant after 20 December
 * 23:59:59, so the last day is included whole with no dead second in between.
 */
export const CAMPAIGN_CLOSES_AT = Date.parse('2026-12-21T00:00:00-04:00');

export type CampaignPhase =
  /** Before it opens: the cover counts down to the launch. */
  | 'before'
  /** Open: the cover counts down to the close and the form is shown. */
  | 'open'
  /** Over: the cover says so and nothing is for sale. */
  | 'closed';

/**
 * Which phase a given instant falls in, or `null` before the clock has
 * started — the caller then shows the cover without a countdown rather than
 * guessing, which is what keeps the server and the first client render equal.
 */
export const campaignPhaseAt = (now: number | null): CampaignPhase | null => {
  if (now === null) return null;
  if (now < CAMPAIGN_OPENS_AT) return 'before';
  if (now < CAMPAIGN_CLOSES_AT) return 'open';
  return 'closed';
};
