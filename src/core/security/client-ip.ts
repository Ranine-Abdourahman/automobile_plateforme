import { isIP } from "node:net";

/**
 * Who the caller is on the network, read from the `X-Forwarded-For` chain, as
 * a key for the attempt counters.
 *
 * Anyone can write that header. Only the entries appended by the proxies we
 * run or rent can be believed, and they are the last ones: with
 * `trustedProxyHops` proxies in front of the application, the caller's address
 * is the entry that many places from the right. With no declared proxy the
 * header is ignored altogether.
 *
 * An IPv4 caller is its address. An IPv6 caller is its /64 network: whoever
 * holds an IPv6 address holds the 2^64 addresses of that network, and counting
 * them one by one would count nothing.
 *
 * The result is validated as an IP address, so an arbitrary string never
 * becomes a counter key, and it is never used to grant a right. An entry that
 * is not a plain address (a port, a local interface) gives nothing.
 */
export function clientIpFrom(forwardedFor: string | null, trustedProxyHops: number): string | null {
  if (!forwardedFor || trustedProxyHops < 1) return null;

  const chain = forwardedFor.split(",").map((entry) => entry.trim());
  const candidate = chain.at(-trustedProxyHops);
  if (!candidate) return null;

  const version = isIP(candidate);
  if (version === 4) return candidate;
  if (version !== 6 || candidate.includes("%")) return null;

  const groups = expandIpv6(candidate);
  if (!groups) return null;

  // ::ffff:a.b.c.d is an IPv4 caller seen through an IPv6 socket.
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff && g6 !== undefined && g7 !== undefined) {
    return [g6 >> 8, g6 & 0xff, g7 >> 8, g7 & 0xff].join(".");
  }
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(":")}::/64`;
}

/** The eight 16-bit groups of an address that `isIP` has already accepted as IPv6. */
function expandIpv6(address: string): number[] | undefined {
  let text = address;

  // A dotted IPv4 tail stands for the last two groups.
  const tailStart = text.lastIndexOf(":") + 1;
  const tail = text.slice(tailStart);
  if (tail.includes(".")) {
    const [a = 0, b = 0, c = 0, d = 0] = tail.split(".").map(Number);
    text = `${text.slice(0, tailStart)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const [head = "", rest] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = rest ? rest.split(":") : [];
  // "::" stands for as many zero groups as it takes to reach eight.
  const zeros = rest === undefined ? [] : new Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");

  const groups = [...left, ...zeros, ...right].map((group) => Number.parseInt(group, 16));
  return groups.length === 8 && groups.every((group) => group >= 0 && group <= 0xffff) ? groups : undefined;
}
