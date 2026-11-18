/** A rule violation that is safe to show to the person: used by the web API and by the WhatsApp bot. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
