type Sql = { exec<T = Record<string, unknown>>(sql: string, ...args: (string | number)[]): Iterable<T> };

const dayFormat = new Intl.DateTimeFormat('en', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
});

function usageDay() {
  const parts = Object.fromEntries(dayFormat.formatToParts().map(part => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

export class CatalogUsage {
  private readonly sql: Sql;

  constructor(state: { storage: { sql: Sql } }) {
    this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS daily_usage (
      day TEXT PRIMARY KEY,
      google_attempts INTEGER NOT NULL DEFAULT 0,
      google_blocked INTEGER NOT NULL DEFAULT 0,
      google_success INTEGER NOT NULL DEFAULT 0,
      google_failure INTEGER NOT NULL DEFAULT 0,
      open_library_success INTEGER NOT NULL DEFAULT 0,
      open_library_failure INTEGER NOT NULL DEFAULT 0
    )`);
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    const today = usageDay();
    if (path === '/metrics') {
      const days = [...this.sql.exec("SELECT * FROM daily_usage WHERE day >= date(?, '-29 days') ORDER BY day DESC", today)];
      return Response.json({ today, days });
    }

    if (path === '/reserve') {
      const { limit } = await request.json() as { limit: number };
      this.sql.exec("DELETE FROM daily_usage WHERE day < date(?, '-29 days')", today);
      this.sql.exec('INSERT OR IGNORE INTO daily_usage (day) VALUES (?)', today);
      const allowed = [...this.sql.exec(
        'UPDATE daily_usage SET google_attempts = google_attempts + 1 WHERE day = ? AND google_attempts < ? RETURNING day',
        today, limit)].length > 0;
      if (!allowed) this.sql.exec('UPDATE daily_usage SET google_blocked = google_blocked + 1 WHERE day = ?', today);
      return Response.json({ allowed, day: today });
    }

    if (path === '/record') {
      const { google, openLibrary, day = today } = await request.json() as {
        google?: boolean; openLibrary?: boolean; day?: string;
      };
      this.sql.exec(`INSERT INTO daily_usage (day, google_success, google_failure, open_library_success, open_library_failure)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(day) DO UPDATE SET
          google_success = google_success + excluded.google_success,
          google_failure = google_failure + excluded.google_failure,
          open_library_success = open_library_success + excluded.open_library_success,
          open_library_failure = open_library_failure + excluded.open_library_failure`,
      day, Number(google === true), Number(google === false), Number(openLibrary === true), Number(openLibrary === false));
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  }
}
