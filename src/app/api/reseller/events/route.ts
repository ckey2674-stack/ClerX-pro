import { NextRequest } from "next/server";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller } from "@/lib/db/models";
import { getJwtSecret } from "@/lib/server-auth";
import { addResellerListener } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) {
    return new Response("Unauthorized", { status: 401 });
  }

  let resellerId: string;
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
  } catch {
    return new Response("Invalid token", { status: 401 });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;
  let heartbeat: NodeJS.Timeout | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      send({ type: "AUTH_SUCCESS" });

      cleanup = addResellerListener(resellerId, (payload) => {
        send(payload);
        if (payload.type === "FORCE_LOGOUT") {
          if (heartbeat) clearInterval(heartbeat);
          if (cleanup) cleanup();
          try {
            controller.close();
          } catch {}
        }
      });

      heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          if (heartbeat) clearInterval(heartbeat);
          if (cleanup) cleanup();
        }
      }, 25000);
    },
    cancel() {
      if (heartbeat) clearInterval(heartbeat);
      if (cleanup) cleanup();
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
