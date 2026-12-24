import { NextRequest } from "next/server";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/db/mongodb";
import { PricingMeta, Reseller } from "@/lib/db/models";
import { getJwtSecret } from "@/lib/server-auth";
import { addResellerListener } from "@/lib/events";
import { getPricingRevision } from "@/lib/pricing-store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) {
    return new Response("Unauthorized", { status: 401 });
  }

  let resellerId: string;
  let initialPricingVersion = 1;
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as {
      id: string;
      type: string;
      tokenVersion?: number;
    };
    if (decoded.type !== "reseller") {
      return new Response("Forbidden", { status: 403 });
    }
    await connectDB();
    const reseller = await Reseller.findById(decoded.id);
    if (
      !reseller ||
      reseller.isBanned ||
      !reseller.isActive ||
      (decoded.tokenVersion ?? 0) !== (reseller.tokenVersion || 0)
    ) {
      const encoder = new TextEncoder();
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                type: "FORCE_LOGOUT",
                reason: "Session invalidated. Please login again.",
              })}\n\n`
            )
          );
          controller.close();
        },
      });
      return new Response(body, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }
    resellerId = decoded.id;
    initialPricingVersion = (await getPricingRevision()).version;
  } catch {
    return new Response("Invalid token", { status: 401 });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;
  let poller: NodeJS.Timeout | null = null;
  let closed = false;
  let lastPricingVersion = initialPricingVersion;
  let tick = 0;

  const stopStream = () => {
    closed = true;
    if (poller) {
      clearInterval(poller);
      poller = null;
    }
    if (cleanup) {
      cleanup();
      cleanup = null;
    }
  };

  const stream = new ReadableStream({
    start(controller) {
      const send = (payload: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      send({ type: "AUTH_SUCCESS", pricingVersion: lastPricingVersion });

      cleanup = addResellerListener(resellerId, (payload) => {
        if (payload.type === "PRICING_UPDATED" && typeof payload.version === "number") {
          if (payload.version <= lastPricingVersion) return;
          lastPricingVersion = payload.version;
        }
        send(payload);
        if (payload.type === "FORCE_LOGOUT") {
          stopStream();
          try {
            controller.close();
          } catch {}
        }
      });

      // Poll DB revision every 3s so multi-instance/serverless deployments push pricing changes in real time
      poller = setInterval(async () => {
        if (closed) return;
        tick += 1;
        try {
          const meta = await PricingMeta.findOne({ key: "pricing" })
            .select("version")
            .lean<{ version?: number }>();
          const curVersion = meta?.version ?? lastPricingVersion;
          if (curVersion > lastPricingVersion) {
            lastPricingVersion = curVersion;
            send({ type: "PRICING_UPDATED", version: curVersion });
          } else if (tick % 8 === 0) {
            controller.enqueue(encoder.encode(`: ping\n\n`));
          }
        } catch {
          try {
            controller.enqueue(encoder.encode(`: ping\n\n`));
          } catch {
            stopStream();
          }
        }
      }, 3000);
    },
    cancel() {
      stopStream();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
