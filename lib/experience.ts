import { prisma } from "@/lib/prisma";
import { INDUSTRIES } from "@/lib/experience-shared";
import type { Industry } from "@/lib/experience-shared";

export {
  INDUSTRIES,
  formatExperienceDates,
} from "@/lib/experience-shared";
export type { Industry } from "@/lib/experience-shared";

export type Experience = {
  id: string;
  company: string;
  title: string;
  location: string;
  startDate: string;
  endDate: string | null;
  industry: Industry;
  highlights: string[];
};

export type ExperienceInput = {
  company: string;
  title: string;
  location: string;
  startDate: string;
  endDate: string | null;
  industry: Industry;
  highlights: string[];
};

export type ExperienceWithRecords = Experience & {
  companyRecord: { id: string; name: string; industry: string };
  highlightRecords: { id: string; text: string; position: number }[];
};

function fromDate(month: string): Date {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1, 1));
}

function toDateStr(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

type RoleWithRelations = {
  id: string;
  title: string;
  location: string | null;
  startDate: Date;
  endDate: Date | null;
  company: { id: string; name: string; industry: string };
  highlights: { id: string; text: string; position: number }[];
};

function toExperience(role: RoleWithRelations): ExperienceWithRecords {
  return {
    id: role.id,
    company: role.company.name,
    title: role.title,
    location: role.location ?? "",
    startDate: toDateStr(role.startDate),
    endDate: role.endDate ? toDateStr(role.endDate) : null,
    industry: role.company.industry as Industry,
    highlights: role.highlights.map((highlight) => highlight.text),
    companyRecord: {
      id: role.company.id,
      name: role.company.name,
      industry: role.company.industry,
    },
    highlightRecords: role.highlights.map((highlight) => ({
      id: highlight.id,
      text: highlight.text,
      position: highlight.position,
    })),
  };
}

const includeCompanyAndHighlights = {
  company: true,
  highlights: { orderBy: { position: "asc" as const } },
};

function isCurrent(entry: Experience): boolean {
  return entry.endDate === null;
}

function byStartDesc(a: Experience, b: Experience): number {
  return b.startDate.localeCompare(a.startDate);
}

export function sortExperience(entries: Experience[]): Experience[] {
  return [...entries].sort((a, b) => {
    if (isCurrent(a) !== isCurrent(b)) {
      return isCurrent(a) ? -1 : 1;
    }
    return byStartDesc(a, b);
  });
}

export async function getAllExperience(): Promise<Experience[]> {
  const roles = await prisma.role.findMany({
    include: includeCompanyAndHighlights,
  });
  return sortExperience(roles.map(toExperience));
}

export async function getExperienceById(id: string): Promise<Experience | null> {
  const role = await prisma.role.findUnique({
    where: { id },
    include: includeCompanyAndHighlights,
  });
  return role ? toExperience(role) : null;
}

export async function addExperience(
  input: ExperienceInput
): Promise<Experience> {
  return prisma.$transaction(async (tx) => {
    const company = await tx.company.upsert({
      where: { name: input.company },
      update: {},
      create: { name: input.company, industry: input.industry },
    });

    const role = await tx.role.create({
      data: {
        title: input.title,
        location: input.location || null,
        startDate: fromDate(input.startDate),
        endDate: input.endDate ? fromDate(input.endDate) : null,
        companyId: company.id,
        highlights: {
          create: input.highlights.map((text, position) => ({ text, position })),
        },
      },
      include: includeCompanyAndHighlights,
    });

    return toExperience(role);
  });
}

export async function updateExperience(
  id: string,
  input: ExperienceInput
): Promise<Experience | null> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.role.findUnique({ where: { id } });
    if (!existing) {
      return null;
    }

    const company = await tx.company.upsert({
      where: { name: input.company },
      update: {},
      create: { name: input.company, industry: input.industry },
    });

    await tx.highlight.deleteMany({ where: { roleId: id } });

    const role = await tx.role.update({
      where: { id },
      data: {
        title: input.title,
        location: input.location || null,
        startDate: fromDate(input.startDate),
        endDate: input.endDate ? fromDate(input.endDate) : null,
        companyId: company.id,
        highlights: {
          create: input.highlights.map((text, position) => ({ text, position })),
        },
      },
      include: includeCompanyAndHighlights,
    });

    return toExperience(role);
  });
}

export async function deleteExperience(id: string): Promise<boolean> {
  const existing = await prisma.role.findUnique({ where: { id } });
  if (!existing) {
    return false;
  }

  await prisma.role.delete({ where: { id } });
  return true;
}

const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function validateExperienceInput(body: unknown): {
  input: ExperienceInput | null;
  errors: Record<string, string>;
} {
  const source = (body ?? {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const company = typeof source.company === "string" ? source.company.trim() : "";
  const title = typeof source.title === "string" ? source.title.trim() : "";
  const location =
    typeof source.location === "string" ? source.location.trim() : "";

  if (!company) {
    errors.company = "Company is required.";
  }
  if (!title) {
    errors.title = "Title is required.";
  }

  const industry =
    typeof source.industry === "string" ? source.industry.trim() : "";
  if (!INDUSTRIES.includes(industry as Industry)) {
    errors.industry = `Industry must be one of: ${INDUSTRIES.join(", ")}.`;
  }

  const startDateValue =
    typeof source.startDate === "string" ? source.startDate.trim() : "";
  if (!startDateValue) {
    errors.startDate = "Start date is required.";
  } else if (!DATE_PATTERN.test(startDateValue)) {
    errors.startDate = "Start date must be in YYYY-MM format.";
  }

  let endDateValue: string | null = null;
  const rawEndDate = source.endDate;
  if (typeof rawEndDate === "string" && rawEndDate.trim()) {
    if (!DATE_PATTERN.test(rawEndDate.trim())) {
      errors.endDate = "End date must be in YYYY-MM format (leave empty for current roles).";
    } else {
      endDateValue = rawEndDate.trim();
    }
  }

  if (
    !errors.startDate &&
    !errors.endDate &&
    startDateValue &&
    endDateValue &&
    endDateValue < startDateValue
  ) {
    errors.endDate = "End date can't be before the start date.";
  }

  let highlights: string[] = [];
  if (source.highlights !== undefined) {
    if (!Array.isArray(source.highlights)) {
      errors.highlights = "Highlights must be a list.";
    } else {
      highlights = source.highlights as string[];
      if (
        highlights.some(
          (item) => typeof item !== "string" || item.trim().length === 0
        )
      ) {
        errors.highlights = "Highlights must be non-empty strings.";
      }
    }
  }

  if (Object.keys(errors).length > 0) {
    return { input: null, errors };
  }

  return {
    input: {
      company,
      title,
      location,
      startDate: startDateValue,
      endDate: endDateValue,
      industry: industry as Industry,
      highlights: highlights.map((item) => item.trim()),
    },
    errors,
  };
}
