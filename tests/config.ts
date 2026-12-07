/**
 * The one cutoff date for tests that use real SEC data.
 * Every filing dated after this day is ignored, so results stay the same
 * when companies file new 10-Ks (most arrive in February and March).
 */
export const LIVE_TEST_AS_OF = '2026-12-07';
