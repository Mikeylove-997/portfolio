import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

function toDateStr(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export async function GET() {
  await connection();

  const companies = await prisma.company.findMany({
    orderBy: { name: "asc" },
    include: {
      roles: {
        orderBy: { startDate: "desc" },
        include: { _count: { select: { highlights: true } } },
      },
    },
  });

  return NextResponse.json(
    companies.map((company) => ({
      id: company.id,
      name: company.name,
      industry: company.industry,
      createdAt: company.createdAt,
      roles: company.roles.map((role) => ({
        id: role.id,
        title: role.title,
        startDate: toDateStr(role.startDate),
        endDate: role.endDate ? toDateStr(role.endDate) : null,
        highlightCount: role._count.highlights,
      })),
    }))
  );
}
