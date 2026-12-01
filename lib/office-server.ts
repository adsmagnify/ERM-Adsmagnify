import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/database.types";
import {
  haversineMeters,
  ipInCidr,
  ipMatches,
  isPublicIp,
  normalizeIp,
  officeIps,
  parseAllowedIps,
  parseGeoFix,
  withOfficeIp,
  type GeoFix,
  type OfficeSettings,
} from "@/lib/office";

type Supabase = SupabaseClient<Database>;

// https://www.cloudflare.com/ips/ — only used when the site sits behind
// Cloudflare. Then the connecting address is a Cloudflare edge, and
// cf-connecting-ip carries the real visitor.
const CLOUDFLARE_RANGES = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
] as const;

function firstListed(value: string | null) {
  return value?.split(",")[0]?.trim() || null;
}

function headerIp(headerList: Headers) {
  // Vercel overwrites these with the address that actually connected, so a
  // browser cannot fake them. Headers like cf-connecting-ip, true-client-ip
  // or x-client-ip pass straight through from the browser on Vercel, so we
  // never trust them on their own — that would let anyone type in the
  // office IP from home.
  const edge = normalizeIp(
    firstListed(headerList.get("x-vercel-forwarded-for")) ||
      headerList.get("x-real-ip") ||
      firstListed(headerList.get("x-forwarded-for"))
  );

  if (edge && CLOUDFLARE_RANGES.some((range) => ipInCidr(edge, range))) {
    return normalizeIp(headerList.get("cf-connecting-ip")) ?? edge;
  }

  return edge;
}

async function lookupOutboundPublicIp() {
  const urls = [
    "https://api.ipify.org?format=json",
    "https://api64.ipify.org?format=json",
  ] as const;

  for (const url of urls) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) continue;
      const body = (await response.json()) as { ip?: string };
      const ip = normalizeIp(body.ip);
      if (ip && isPublicIp(ip)) return ip;
    } catch {
      // Try the next lookup.
    }
  }

  return null;
}

export async function getRequestIp() {
  const headerList = await headers();
  return headerIp(headerList);
}

export async function getClientPublicIp() {
  const requestIp = await getRequestIp();
  if (isPublicIp(requestIp) && requestIp) return requestIp;

  // Localhost / LAN: the browser request looks like 127.0.0.1. Ask the
  // internet what public address this machine is using instead.
  if (process.env.VERCEL === "1") return requestIp;

  return (await lookupOutboundPublicIp()) ?? requestIp;
}

export function presenceBypassEnabled() {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.OFFICE_ALLOW_REMOTE === "true"
  );
}

export async function loadOfficeSettings(
  supabase: Supabase
): Promise<OfficeSettings | null> {
  const { data, error } = await supabase
    .from("office_settings")
    .select("id, label, address, lat, lng, radius_m, allowed_ips, static_ip")
    .eq("id", 1)
    .maybeSingle();

  let row = data;
  if (error) {
    const fallback = await supabase
      .from("office_settings")
      .select("id, label, address, lat, lng, radius_m, allowed_ips")
      .eq("id", 1)
      .maybeSingle();
    row = fallback.data
      ? { ...fallback.data, static_ip: null }
      : null;
  }

  if (!row) return null;

  return {
    id: row.id,
    label: row.label,
    address: row.address,
    lat: Number(row.lat),
    lng: Number(row.lng),
    radius_m: Number(row.radius_m),
    allowed_ips: parseAllowedIps(row.allowed_ips),
    static_ip: row.static_ip ? String(row.static_ip) : null,
  };
}

export function assertNearOfficeForSetup(
  office: OfficeSettings | null,
  input: { lat?: number; lng?: number; accuracy?: number }
): { error: string | null; fix: GeoFix | null } {
  const fix = parseGeoFix(input);

  if (!fix) {
    return {
      error: "Allow location so we can confirm you are at the office.",
      fix: null,
    };
  }

  if (!office) {
    return { error: "Office location is not set up yet.", fix };
  }

  const distance = haversineMeters(fix.lat, fix.lng, office.lat, office.lng);
  if (distance > Math.max(office.radius_m, 1500)) {
    return {
      error: "Go to the Churchgate office, then save this network.",
      fix,
    };
  }

  return { error: null, fix };
}

export function assertAtOffice(
  office: OfficeSettings | null,
  ip: string | null,
  input: { lat?: number; lng?: number; accuracy?: number }
): { error: string | null; fix: GeoFix | null } {
  const fix = parseGeoFix(input);

  if (presenceBypassEnabled()) {
    return { error: null, fix };
  }

  if (!fix) {
    return {
      error: "Allow location to clock in at the office.",
      fix: null,
    };
  }

  if (!office) {
    return { error: "Office location is not set up yet.", fix };
  }

  const distance = haversineMeters(fix.lat, fix.lng, office.lat, office.lng);
  const slack = Math.min(Math.max(fix.accuracy, 0), 120);
  const atOffice = distance <= office.radius_m + slack;
  const preciseEnough = !(fix.accuracy > 800 && distance > office.radius_m);

  if (!atOffice) {
    return {
      error: "You need to be at the Churchgate office to clock in or out.",
      fix,
    };
  }

  if (!preciseEnough) {
    return {
      error: "Location is too imprecise. Allow precise location, then try again.",
      fix,
    };
  }

  // GPS alone is never enough: browsers report whatever location they are
  // told, and accepting it used to let mobile data in and save phone IPs.
  // The office network (kept current by the office beacon) is the real gate.
  const saved = officeIps(office);
  if (ip && isPublicIp(ip) && ipMatches(ip, saved)) {
    return { error: null, fix };
  }

  const seen = ip && isPublicIp(ip) ? ` Your network: ${ip}.` : "";
  if (!saved.length) {
    return {
      error: `Office Wi-Fi is not saved yet. Ask an admin to save the office network.${seen}`,
      fix,
    };
  }

  return {
    error:
      "You are not on the office Wi-Fi. Connect to it, turn off mobile data, and try again. " +
      `If the office internet just restarted, wait 2–3 minutes and retry.${seen}`,
    fix,
  };
}

export type BeaconResult =
  | { ok: true; ip: string; changed: boolean }
  | { ok: false; ip: string | null; error: string };

/**
 * Called by the always-on office PC. Whatever public address that PC is
 * using right now is, by definition, the office's address, so save it.
 */
export async function saveOfficeIpFromBeacon(
  ip: string | null
): Promise<BeaconResult> {
  const normalized = normalizeIp(ip);
  if (!normalized || !isPublicIp(normalized)) {
    return { ok: false, ip: normalized, error: "Request did not come from a public IP." };
  }

  const admin = createAdminClient();
  const office = await loadOfficeSettings(admin);
  if (!office) {
    return { ok: false, ip: normalized, error: "Office location is not set up yet." };
  }

  if (ipMatches(normalized, officeIps(office))) {
    return { ok: true, ip: normalized, changed: false };
  }

  const next = withOfficeIp(office, normalized);
  const updatedAt = new Date().toISOString();
  const { error } = await admin
    .from("office_settings")
    .update({
      static_ip: next.static_ip,
      allowed_ips: next.allowed_ips,
      updated_at: updatedAt,
    })
    .eq("id", 1);

  if (error) {
    // static_ip column missing on older databases.
    const fallback = await admin
      .from("office_settings")
      .update({ allowed_ips: next.allowed_ips, updated_at: updatedAt })
      .eq("id", 1);
    if (fallback.error) {
      return { ok: false, ip: normalized, error: fallback.error.message };
    }
  }

  return { ok: true, ip: normalized, changed: true };
}
