import type { JobSearchCriteria } from "../../types/job.interface.js";

const htmlEntities: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

export const stripHtml = (input: string): string => {
  if (!input) return "";

  return input
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/gi, (entity) => {
      return htmlEntities[entity.toLowerCase()] ?? entity;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

export const inferWorkMode = (
  ...inputs: (string | null | undefined)[]
): ("remote" | "hybrid" | "onsite")[] => {
  const combined = inputs.filter(Boolean).join(" ").toLowerCase();
  if (!combined) return [];

  const modes: ("remote" | "hybrid" | "onsite")[] = [];
  if (/\bremote\b/.test(combined)) modes.push("remote");
  if (/\bhybrid\b/.test(combined)) modes.push("hybrid");
  if (/\bon-?site\b/.test(combined)) modes.push("onsite");
  return modes;
};

export const matchesTargetCriteria = (
  title: string,
  description: string,
  criteria: JobSearchCriteria,
): boolean => {
  const normalizedTitle = title.toLowerCase();
  const normalizedBody = `${normalizedTitle}\n${description.toLowerCase()}`;

  const roleMatched = criteria.targetRoles.some((role) => {
    const cleanRole = role.trim().toLowerCase();
    if (!cleanRole) return false;
    if (normalizedTitle.includes(cleanRole)) return true;

    const tokens = cleanRole
      .split(/[\s/,-]+/)
      .filter((token) => token.length >= 3 && token !== "developer" && token !== "engineer");
    return tokens.length > 0 && tokens.every((token) => normalizedTitle.includes(token));
  });

  if (roleMatched) return true;

  if (criteria.mandatorySkills.length > 0 && /backend|api|server|node|platform/i.test(normalizedTitle)) {
    const matchedMandatory = criteria.mandatorySkills.filter((skill) =>
      normalizedBody.includes(skill.trim().toLowerCase()),
    );
    if (matchedMandatory.length > 0) return true;
  }

  return false;
};

export const matchesPreferredLocationOrRemote = (
  jobLocations: string[],
  workMode: ("remote" | "hybrid" | "onsite")[],
  criteria: JobSearchCriteria,
): boolean => {
  if (workMode.includes("remote") && criteria.workMode.includes("remote")) {
    return true;
  }

  if (criteria.preferredLocations.length === 0) {
    return true;
  }

  const normalizedJobLocations = jobLocations.map((loc) =>
    loc.toLowerCase().replace(/\bbangalore\b/g, "bengaluru"),
  );

  return criteria.preferredLocations.some((preferred) => {
    const normalizedPreferred = preferred
      .trim()
      .toLowerCase()
      .replace(/\bbangalore\b/g, "bengaluru");
    if (!normalizedPreferred) return false;
    if (normalizedPreferred === "remote") {
      return (
        workMode.includes("remote") ||
        normalizedJobLocations.some((loc) => loc.includes("remote"))
      );
    }
    return normalizedJobLocations.some(
      (loc) =>
        loc.includes(normalizedPreferred) ||
        loc.includes("india") ||
        loc.includes("anywhere"),
    );
  });
};

export const parseSlugList = (raw?: string): string[] => {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter((item) => /^[a-z0-9._-]+$/.test(item)),
    ),
  );
};
