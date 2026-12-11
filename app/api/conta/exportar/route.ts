import { headers } from "next/headers";
import { exportUserData } from "@/lib/account-export";
import { auth } from "@/lib/auth";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Não autenticado." }, { status: 401 });
  const data = await exportUserData(session.user.id);
  const day = new Date().toISOString().slice(0, 10);
  const body = JSON.stringify(data, (_key, value) => (typeof value === "bigint" ? value.toString() : value), 2);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="minhas-financas-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
