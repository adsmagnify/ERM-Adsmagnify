import { createHash, timingSafeEqual } from "node:crypto";
import { getClientPublicIp, saveOfficeIpFromBeacon } from "@/lib/office-server";

// The always-on office PC calls this every couple of minutes
// (scripts/office-beacon.ps1). When the ISP hands the office router a new
// public IP, the next call saves it, so clock-in keeps working without an
// admin re-saving the network.

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

function authorized(request: Request, secret: string) {
  const sent = request.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(sent), digest(`Bearer ${secret}`));
}

export async function POST(request: Request) {
  const secret = process.env.OFFICE_BEACON_SECRET?.trim();
  if (!secret || secret.length < 24) {
    return Response.json(
      { ok: false, error: "OFFICE_BEACON_SECRET is not set (needs 24+ characters)." },
      { status: 503 }
    );
  }

  if (!authorized(request, secret)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ip = await getClientPublicIp();
  const result = await saveOfficeIpFromBeacon(ip);
  return Response.json(result, { status: result.ok ? 200 : 422 });
}
