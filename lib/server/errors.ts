/** A rule violation that is safe to show to the person: used by the web API and by the WhatsApp bot. */
export class HttpError extends Error {
  /** `code` is a stable machine-readable reason (e.g. LOCATION_REQUIRED) the website can react to. */
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}
