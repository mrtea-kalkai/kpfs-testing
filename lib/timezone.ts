/**
 * Application-wide timezone configuration.
 *
 * All cron schedules, cron evaluation, "next run" computations and any
 * user-facing date/time formatting on the devtools page are interpreted
 * in Swiss time (CET / CEST). IANA name `Europe/Zurich` correctly
 * handles the CET ↔ CEST DST transitions automatically.
 */
export const APP_TIMEZONE = "Europe/Zurich";

/** BCP-47 locale used for user-facing date/time formatting (Swiss German). */
export const APP_LOCALE = "de-CH";
