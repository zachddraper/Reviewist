import { NextResponse, type NextRequest } from "next/server";

/** Signed-out visitors to /account go to the sign-in page. */
export function proxy(request: NextRequest) {
  if (request.cookies.has("example-session")) return NextResponse.next();
  return NextResponse.redirect(new URL("/sign-in", request.url));
}

export const config = { matcher: ["/account"] };
