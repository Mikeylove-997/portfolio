import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";

type ExperienceEntry = {
  company: string;
  title: string;
  location: string;
  startDate: string;
  endDate: string | null;
  industry: string;
  highlights: string[];
};

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

function firstOfMonth(month: string): Date {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1, 1));
}

async function main() {
  const raw = readFileSync(path.join(process.cwd(), "data/experience.json"), "utf8");
  const entries = JSON.parse(raw) as ExperienceEntry[];

  for (const entry of entries) {
    if (!entry.startDate) continue;

    const company = await prisma.company.upsert({
      where: { name: entry.company },
      update: {},
      create: { name: entry.company, industry: entry.industry },
    });

    const startDate = firstOfMonth(entry.startDate);
    const endDate = entry.endDate ? firstOfMonth(entry.endDate) : null;

    const existingRole = await prisma.role.findFirst({
      where: { companyId: company.id, title: entry.title, startDate },
    });
    if (existingRole) continue;

    await prisma.role.create({
      data: {
        title: entry.title,
        location: entry.location || null,
        startDate,
        endDate,
        companyId: company.id,
        highlights: {
          create: entry.highlights.map((text, position) => ({ text, position })),
        },
      },
    });
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
