import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return new Response(null, { status: 401 });
  const { id } = await params;
  const merchant = await prisma.merchant.findFirst({
    where: { id, OR: [{ userId: null }, { userId: session.user.id }] },
    select: { image: true, imageType: true },
  });
  if (!merchant?.image || !merchant.imageType) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(merchant.image), {
    headers: {
      "Content-Type": merchant.imageType,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
