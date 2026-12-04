// All configuration in one place. Read lazily (getters) so `next build` never needs secrets.
const flag = (v: string | undefined) => v === 'true';
const prod = () => process.env.NODE_ENV === 'production';

export const env = {
  get mongoUri() { return process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/preowned'; },
  /** Signs login codes and session tokens. REQUIRED (16+ chars) in production. */
  get authSecret() {
    const s = process.env.AUTH_SECRET;
    if (s && s.length >= 16) return s;
    if (prod() && !flag(process.env.ALLOW_DEV_ENDPOINTS)) throw new Error('AUTH_SECRET must be set to 16+ random characters');
    return 'dev-only-insecure-secret-change-me';
  },
  get publicBaseUrl() { return (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/$/, ''); },
  /** false = new ads wait for approval via the admin API */
  get autoPublish() { return process.env.AUTO_PUBLISH !== 'false'; },
  /** WhatsApp numbers (with country code, comma separated) allowed into /admin. */
  get adminPhones(): Set<string> {
    return new Set((process.env.ADMIN_PHONES || '').split(',').map((p) => p.replace(/\D/g, '')).filter(Boolean));
  },
  /** Bot: refuse shared *places* (a named venue is a map pick, not where you are). Turn off if real phones get rejected. */
  get geoRejectNamedPlaces() { return process.env.GEO_WA_REJECT_NAMED !== 'false'; },
  get adminToken() { return process.env.ADMIN_TOKEN || ''; },
  /** Enables /api/dev/* (reset + seed + outbox). Never enable on a live deployment. */
  get allowDev() { return flag(process.env.ALLOW_DEV_ENDPOINTS); },
  /** Returns the login code in the API response (local testing without WhatsApp). Never enable live. */
  get devShowOtp() { return flag(process.env.DEV_SHOW_OTP); },
  /** Added to 10-digit numbers */
  get countryCode() { return process.env.DEFAULT_COUNTRY_CODE || '91'; },
  wa: {
    get token() { return process.env.WA_ACCESS_TOKEN || ''; },
    get phoneNumberId() { return process.env.WA_PHONE_NUMBER_ID || ''; },
    get verifyToken() { return process.env.WA_VERIFY_TOKEN || ''; },
    get appSecret() { return process.env.WA_APP_SECRET || ''; },
    get graphVersion() { return process.env.WA_GRAPH_VERSION || 'v21.0'; },
    /** Approved authentication template (login codes outside the 24-hour window) */
    get tplOtp() { return process.env.WA_TPL_OTP || ''; },
    /** Approved utility template with ONE body variable: "Preowned update: {{1}}" */
    get tplUpdate() { return process.env.WA_TPL_UPDATE || ''; },
    get tplLang() { return process.env.WA_TPL_LANG || 'en'; },
  },
};

/** No WhatsApp token = messages are recorded to the outbox instead of being sent. */
export const isDryRun = () => !env.wa.token;

/** Porter delivery (https://porter.in/api-integrations). No PORTER_API_KEY = dry-run: fake quotes and bookings so you can test the flow. */
export const porterEnv = {
  get apiKey() { return process.env.PORTER_API_KEY || ''; },
  /** Use the UAT/sandbox URL Porter gave you while testing. Check the exact base URL in the docs that came with your credentials. */
  get baseUrl() { return (process.env.PORTER_BASE_URL || 'https://pfe-apigw.porter.in').replace(/\/$/, ''); },
  /** Shared secret you add to the webhook URL you give Porter: /api/porter/webhook?token=... */
  get webhookToken() { return process.env.PORTER_WEBHOOK_TOKEN || ''; },
  /** Porter's order API needs city and state; one service area = one city, so they are configured here. */
  get city() { return process.env.PORTER_CITY || 'Bengaluru'; },
  get state() { return process.env.PORTER_STATE || 'Karnataka'; },
};
export const porterDryRun = () => !porterEnv.apiKey;

/**
 * Razorpay Route: the buyer's payment is captured, then a transfer to the seller's *linked account* is created ON HOLD.
 * The money stays with Razorpay until we release the transfer (buyer accepts the item) or refund the payment.
 * No RAZORPAY_KEY_ID/SECRET = demo mode: nothing is charged and "paying" is simulated (dev only, see demoPaymentsAllowed).
 */
export const rzpEnv = {
  get keyId() { return process.env.RAZORPAY_KEY_ID || ''; },
  get keySecret() { return process.env.RAZORPAY_KEY_SECRET || ''; },
  /** The secret you typed into Razorpay Dashboard > Webhooks (NOT the API key secret). */
  get webhookSecret() { return process.env.RAZORPAY_WEBHOOK_SECRET || ''; },
  get baseUrl() { return (process.env.RAZORPAY_BASE_URL || 'https://api.razorpay.com').replace(/\/$/, ''); },
};
export const rzpDemo = () => !rzpEnv.keyId || !rzpEnv.keySecret;
/** Simulated payments are only allowed for local testing, never on a production server. */
export const demoPaymentsAllowed = () => rzpDemo() && (env.allowDev || process.env.NODE_ENV !== 'production');

export const MAX_IMAGES = 5;
export const HOUR = 3_600_000;
export const BID_TTL = 48 * HOUR; // a bid stays valid this long after it was last changed
export const PAY_TTL = 24 * HOUR; // buyer must fund escrow within this long after the seller accepts
export const MAX_REVISIONS = 5; // limits bid changes (stops buyers probing for the minimum)
/** WhatsApp only allows free-form messages within 24 h of the user's last message. */
export const SERVICE_WINDOW = 23.5 * HOUR;

/** Refuse to run with the testing back doors open while real WhatsApp messages are being sent. */
export function assertSafeConfig() {
  if (!isDryRun() && (env.allowDev || env.devShowOtp)) {
    throw new Error('ALLOW_DEV_ENDPOINTS / DEV_SHOW_OTP must be off when WA_ACCESS_TOKEN is set');
  }
  if (rzpEnv.keyId.startsWith('rzp_live_') && (env.allowDev || env.devShowOtp)) {
    throw new Error('ALLOW_DEV_ENDPOINTS / DEV_SHOW_OTP must be off when a live Razorpay key is set');
  }
}
