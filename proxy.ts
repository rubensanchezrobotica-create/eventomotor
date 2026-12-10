import { NextResponse, type NextRequest } from "next/server";
import { trackLandingEnabled } from "@/lib/track-participation/activation.server";
import { loadTrackCatalog } from "@/lib/track-participation/editorial.server";

export async function proxy(request: NextRequest) {
  const family = request.nextUrl.pathname.replace(/\/$/, "") === "/rodadas-moto-2027" ? "motorcycle" : "car";
  if (!trackLandingEnabled(family)) return NextResponse.next();

  // Check before Next starts streaming HTML or Flight, while status and headers are writable.
  try {
    await loadTrackCatalog(family, 2027);
  } catch {
    return new NextResponse("Calendario temporalmente no disponible. Vuelve a intentarlo en unos minutos.", {
      status: 503,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Retry-After": "60",
      },
    });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/rodadas-moto-2027", "/trackdays-espana-2027"],
};
