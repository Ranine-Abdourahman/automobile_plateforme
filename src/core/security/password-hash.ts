import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Passwords are stored as salted scrypt hashes, with the parameters next to
 * the hash:
 *
 *   scrypt$N$r$p$salt$key        (salt and key in base64url)
 *
 * `CURRENT` is what new hashes use. N = 2^15, r = 8, p = 3 is one of the
 * configurations OWASP recommends for scrypt: about 32 MiB of memory per hash.
 * These are technical settings, not business rules.
 *
 * Raising the cost later: raise `CURRENT` and leave `FLOOR` alone. Hashes
 * written before stay valid, and `passwordNeedsRehash` marks them so that
 * sign-in rewrites them with the new cost.
 */
export type ScryptCost = { cost: number; blockSize: number; parallelism: number };

const CURRENT: ScryptCost = { cost: 32_768, blockSize: 8, parallelism: 3 };

/** The weakest parameters ever written by this application. Never raised, never lowered. */
const FLOOR: ScryptCost = { cost: 32_768, blockSize: 8, parallelism: 1 };

/** A stored hash is only ever verified within these bounds, whatever it claims. */
const CEILING: ScryptCost = { cost: 1_048_576, blockSize: 16, parallelism: 16 };

const SALT_BYTES = 16;
const KEY_BYTES = 32;

function derive(password: string, salt: Buffer, parameters: ScryptCost): Promise<Buffer> {
  const { cost, blockSize, parallelism } = parameters;
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      KEY_BYTES,
      { N: cost, r: blockSize, p: parallelism, maxmem: 256 * cost * blockSize },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, CURRENT);
  return ["scrypt", CURRENT.cost, CURRENT.blockSize, CURRENT.parallelism, salt.toString("base64url"), key.toString("base64url")].join("$");
}

function isPowerOfTwo(value: number): boolean {
  return Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;
}

type ParsedHash = { parameters: ScryptCost; salt: Buffer; key: Buffer };

/** Reads a stored hash, or nothing when it is not one of ours or is out of bounds. */
function parseHash(stored: string): ParsedHash | undefined {
  const [scheme, cost, blockSize, parallelism, salt, key, ...rest] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key || rest.length > 0) return undefined;

  const parameters = { cost: Number(cost), blockSize: Number(blockSize), parallelism: Number(parallelism) };
  const withinBounds =
    isPowerOfTwo(parameters.cost) &&
    parameters.cost >= FLOOR.cost &&
    parameters.cost <= CEILING.cost &&
    Number.isInteger(parameters.blockSize) &&
    parameters.blockSize >= FLOOR.blockSize &&
    parameters.blockSize <= CEILING.blockSize &&
    Number.isInteger(parameters.parallelism) &&
    parameters.parallelism >= FLOOR.parallelism &&
    parameters.parallelism <= CEILING.parallelism;
  if (!withinBounds) return undefined;

  const keyBytes = Buffer.from(key, "base64url");
  if (keyBytes.length !== KEY_BYTES) return undefined;
  return { parameters, salt: Buffer.from(salt, "base64url"), key: keyBytes };
}

/**
 * True when `password` is the one that produced `stored`. Anything that is not
 * a hash written by `hashPassword`, or whose parameters are below the floor or
 * unreasonably large, is refused without being computed.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseHash(stored);
  if (!parsed) return false;
  return timingSafeEqual(await derive(password, parsed.salt, parsed.parameters), parsed.key);
}

/**
 * True when a stored hash was written with weaker parameters than the current
 * ones: after a successful sign-in it should be rewritten with `hashPassword`.
 */
export function passwordNeedsRehash(stored: string, current: ScryptCost = CURRENT): boolean {
  const parsed = parseHash(stored);
  if (!parsed) return true;
  const { parameters } = parsed;
  return (
    parameters.cost < current.cost ||
    parameters.blockSize < current.blockSize ||
    parameters.parallelism < current.parallelism
  );
}

let decoy: Promise<string> | undefined;

/**
 * Spends the time of a real verification when no account or no password
 * exists, so that the answer time does not reveal which addresses have an
 * account. Always resolves to false.
 */
export async function verifyAgainstNothing(password: string): Promise<false> {
  decoy ??= hashPassword(randomBytes(SALT_BYTES).toString("base64url"));
  await verifyPassword(password, await decoy);
  return false;
}
