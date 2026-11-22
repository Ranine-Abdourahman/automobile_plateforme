import { describe, expect, it } from "vitest";
import { clientIpFrom } from "@/core/security/client-ip";

describe("clientIpFrom", () => {
  it("trusts nothing while no proxy is declared: a header anyone can write is ignored", () => {
    expect(clientIpFrom("203.0.113.9", 0)).toBeNull();
    expect(clientIpFrom("203.0.113.9, 198.51.100.7", 0)).toBeNull();
  });

  it("reads the address added by the one trusted proxy, not what the caller wrote before it", () => {
    expect(clientIpFrom("1.2.3.4, 198.51.100.7", 1)).toBe("198.51.100.7");
    expect(clientIpFrom("198.51.100.7", 1)).toBe("198.51.100.7");
  });

  it("skips as many trusted proxies as declared, counting from the right", () => {
    expect(clientIpFrom("1.2.3.4, 198.51.100.7, 10.0.0.1", 2)).toBe("198.51.100.7");
  });

  it("gives nothing when the chain is shorter than the declared proxies", () => {
    expect(clientIpFrom("10.0.0.1", 2)).toBeNull();
    expect(clientIpFrom(null, 1)).toBeNull();
    expect(clientIpFrom("", 1)).toBeNull();
  });

  it("gives nothing for a value that is not an address, so it never becomes a counter key", () => {
    expect(clientIpFrom("not-an-address", 1)).toBeNull();
    expect(clientIpFrom("1.2.3.4, <script>", 1)).toBeNull();
    expect(clientIpFrom(`1.2.3.4, ${"9".repeat(500)}`, 1)).toBeNull();
  });

  it("counts a whole IPv6 network as one caller: the last 64 bits are free to choose", () => {
    expect(clientIpFrom("2001:db8:1:2:aaaa:bbbb:cccc:dddd", 1)).toBe("2001:db8:1:2::/64");
    expect(clientIpFrom("2001:db8:1:2::1", 1)).toBe("2001:db8:1:2::/64");
    expect(clientIpFrom("2001:db8:1:3::1", 1)).toBe("2001:db8:1:3::/64");
  });

  it("writes an IPv6 network one way only, however the address was spelled", () => {
    expect(clientIpFrom(" 2001:DB8::1 ", 1)).toBe("2001:db8:0:0::/64");
    expect(clientIpFrom("2001:0db8:0000:0000:0000:0000:0000:0001", 1)).toBe("2001:db8:0:0::/64");
    expect(clientIpFrom("::1", 1)).toBe("0:0:0:0::/64");
  });

  it("reads an IPv4 address written in IPv6 form as the IPv4 address it is", () => {
    expect(clientIpFrom("::ffff:203.0.113.9", 1)).toBe("203.0.113.9");
    expect(clientIpFrom("::FFFF:cb00:7109", 1)).toBe("203.0.113.9");
  });

  it("gives nothing for an address tied to a local interface", () => {
    expect(clientIpFrom("fe80::1%eth0", 1)).toBeNull();
  });
});
