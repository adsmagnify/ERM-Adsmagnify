export type OfficeSettings = {
  id: number;
  label: string;
  address: string;
  lat: number;
  lng: number;
  radius_m: number;
  allowed_ips: string[];
  static_ip: string | null;
};

export type GeoFix = {
  lat: number;
  lng: number;
  accuracy: number;
};

const EARTH_M = 6_371_000;

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
) {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function parseGeoFix(input: {
  lat?: number;
  lng?: number;
  accuracy?: number;
}): GeoFix | null {
  const { lat, lng, accuracy } = input;
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !Number.isFinite(accuracy) ||
    lat === undefined ||
    lng === undefined ||
    accuracy === undefined
  ) {
    return null;
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180 || accuracy < 0) {
    return null;
  }
  return { lat, lng, accuracy };
}

export function normalizeIp(value: string | null | undefined) {
  if (!value) return null;
  let ip = value.trim();
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  if (ip === "::1") return "127.0.0.1";
  ip = ip.replace(/\/\d+$/, "");
  const withoutPort = ip.includes(".") ? ip.replace(/:\d+$/, "") : ip;
  return withoutPort.replace(/^\[([^\]]+)\](?::\d+)?$/, "$1") || null;
}

export function isLoopbackIp(ip: string) {
  return ip === "127.0.0.1" || ip === "::1" || ip.startsWith("127.");
}

export function isPublicIp(ip: string | null | undefined) {
  const value = normalizeIp(ip);
  if (!value) return false;
  if (isLoopbackIp(value)) return false;
  if (value.includes(":")) {
    const lower = value.toLowerCase();
    if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
      return false;
    }
    return true;
  }
  const parts = value.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part))) return false;
  const [a, b] = parts;
  if (a === 10) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  return true;
}

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const bytes = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (bytes.some((byte) => !Number.isInteger(byte) || byte > 255)) return null;
  return bytes;
}

function parseIpv6(ip: string): number[] | null {
  let value = ip.toLowerCase().split("%")[0];

  // Embedded IPv4 tail, e.g. 64:ff9b::1.2.3.4
  const lastColon = value.lastIndexOf(":");
  const tail = value.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = parseIpv4(tail);
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    value = `${value.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = value.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;

  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...rest];
  const bytes: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    const word = parseInt(group, 16);
    bytes.push(word >> 8, word & 0xff);
  }
  return bytes;
}

/** 4 bytes for IPv4, 16 bytes for IPv6, null if it is not an IP. */
function ipBytes(ip: string | null | undefined): number[] | null {
  const value = normalizeIp(ip);
  if (!value) return null;
  return value.includes(":") ? parseIpv6(value) : parseIpv4(value);
}

function samePrefix(a: number[], b: number[], bits: number) {
  if (a.length !== b.length) return false;
  let remaining = Math.max(0, Math.min(bits, a.length * 8));
  for (let i = 0; remaining > 0; i++) {
    const take = Math.min(8, remaining);
    const mask = (0xff << (8 - take)) & 0xff;
    if ((a[i] & mask) !== (b[i] & mask)) return false;
    remaining -= take;
  }
  return true;
}

export function ipInCidr(ip: string, cidr: string) {
  const [base, length] = cidr.split("/");
  const a = ipBytes(ip);
  const b = parseIpv4(base) ?? parseIpv6(base);
  if (!a || !b || a.length !== b.length) return false;
  const bits = length === undefined ? a.length * 8 : Number(length);
  return Number.isInteger(bits) && samePrefix(a, b, bits);
}

// Every device on one office LAN shares the same IPv6 /64, but each phone
// gets its own address inside it and rotates it (privacy addresses). So for
// IPv6 we match the network, not the exact address. IPv4 stays exact: the
// whole office sits behind the router's one public address.
const IPV6_NETWORK_BITS = 64;

export function ipMatches(ip: string, allowed: string[]) {
  const bytes = ipBytes(ip);
  if (!bytes) return false;
  const bits = bytes.length === 16 ? IPV6_NETWORK_BITS : 32;
  return allowed.some((item) => {
    const other = ipBytes(item);
    return Boolean(other) && samePrefix(bytes, other as number[], bits);
  });
}

export function officeIps(office: Pick<OfficeSettings, "static_ip" | "allowed_ips">) {
  return [
    ...new Set(
      [office.static_ip, ...office.allowed_ips]
        .map((item) => normalizeIp(item))
        .filter((item): item is string => Boolean(item))
    ),
  ];
}

export function withOfficeIp(
  office: Pick<OfficeSettings, "static_ip" | "allowed_ips">,
  ip: string
) {
  const normalized = normalizeIp(ip);
  if (!normalized) {
    return {
      static_ip: office.static_ip,
      allowed_ips: office.allowed_ips,
    };
  }

  const nextIps = [
    normalized,
    ...officeIps(office).filter((item) => item !== normalized),
  ].slice(0, 10);

  return {
    static_ip: normalized,
    allowed_ips: nextIps,
  };
}

export function parseAllowedIps(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .replace(/[{}]/g, "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}
