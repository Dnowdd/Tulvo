import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const guestRoutes = ["/login"];
const publicRoutes = ["/redefinir-senha", "/verificar-email", "/termos", "/privacidade"];

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (publicRoutes.includes(pathname)) return NextResponse.next();
  const isGuestRoute = guestRoutes.includes(pathname);
  // Checagem otimista (só o cookie). A validação real da sessão
  // acontece no layout protegido, junto ao banco.
  const sessionCookie = getSessionCookie(request);

  if (!isGuestRoute && !sessionCookie) {
    const loginUrl = new URL("/login", request.nextUrl);
    if (pathname !== "/") loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isGuestRoute && sessionCookie) {
    return NextResponse.redirect(new URL("/", request.nextUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.png$).*)"],
};
