/** Dollars per million tokens. Cache writes are a multiple of the input price. */
export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
}

/** A cache entry that lives 5 minutes costs 1.25× the input to write; one of an hour, 2×. */
export const WRITE_5M = 1.25;
export const WRITE_1H = 2;

/**
 * The API list prices of Anthropic, as of November 2026. The app estimates what the tokens would
 * cost on the API: on a subscription plan the tokens are not billed one by one. Models of other
 * providers are left out (their prices change too often to ship in the app): their tokens are
 * counted, their cost is not.
 */
const PRICES: Array<[RegExp, ModelPrice]> = [
  [/^claude-(fable|mythos)-5-2/, { input: 8, output: 40, cacheRead: 0.2 }],
  [/^claude-(fable|mythos)-5-1/, { input: 10, output: 50, cacheRead: 0.25 }],
  [/^claude-(fable|mythos)-5/, { input: 10, output: 50, cacheRead: 1 }],
  [/^claude-opus-5-5/, { input: 4, output: 20, cacheRead: 0.2 }],
  [/^claude-opus-(5|4-[5-9])/, { input: 5, output: 25, cacheRead: 0.5 }],
  [/^claude-opus-(4|3)/, { input: 15, output: 75, cacheRead: 1.5 }],
  [/^claude-sonnet-5-5/, { input: 2, output: 10, cacheRead: 0.1 }],
  [/^claude-sonnet-5/, { input: 2, output: 10, cacheRead: 0.2 }],
  [/^claude-(sonnet-4|3-7-sonnet|3-5-sonnet)/, { input: 3, output: 15, cacheRead: 0.3 }],
  [/^claude-haiku-5-5/, { input: 0.1, output: 0.5, cacheRead: 0.01 }],
  [/^claude-haiku-4-5/, { input: 1, output: 5, cacheRead: 0.1 }],
  [/^claude-(3-5-haiku|haiku-3-5)/, { input: 0.8, output: 4, cacheRead: 0.08 }],
];

/** The price of a model as a conversation file names it (`claude-opus-5-5[1m]`, dated or not). */
export function priceOf(model: string): ModelPrice | null {
  const id = model
    .toLowerCase()
    .replace(/\[.*?\]/g, '')
    .trim();
  for (const [pattern, price] of PRICES) if (pattern.test(id)) return price;
  return null;
}

export interface PricedTokens {
  input: number;
  write5m: number;
  write1h: number;
  cacheRead: number;
  output: number;
}

/** Dollars, or null when the model has no known price. */
export function costOf(model: string, tokens: PricedTokens): number | null {
  const price = priceOf(model);
  if (!price) return null;
  return (
    (tokens.input * price.input +
      tokens.write5m * price.input * WRITE_5M +
      tokens.write1h * price.input * WRITE_1H +
      tokens.cacheRead * price.cacheRead +
      tokens.output * price.output) /
    1_000_000
  );
}
