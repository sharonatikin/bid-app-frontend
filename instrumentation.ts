// Runs once when the server starts: begins the background housekeeping timer (expired orders, old codes, etc.).
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startSweeper } = await import('./lib/server/services/sweep');
    startSweeper();
  }
}
