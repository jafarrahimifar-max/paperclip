import { describe, expect, it, vi } from "vitest";
import { backfillLegacySkillVersions } from "../services/company-skills.js";

function makeLegacySkillRow(overrides: Record<string, unknown> = {}) {
  const now = new Date("2026-11-17T00:00:00Z");
  return {
    id: "skill-1",
    companyId: "company-1",
    folderId: null,
    key: "company/company-1/legacy-skill",
    slug: "legacy-skill",
    name: "Legacy Skill",
    description: null,
    markdown: "---\nname: Legacy Skill\n---\n\nFollow these instructions.\n",
    sourceType: "github",
    sourceLocator: "https://github.com/example/skills",
    sourceRef: "0123456789abcdef0123456789abcdef01234567",
    trustLevel: "markdown_only",
    compatibility: "compatible",
    fileInventory: [{ path: "SKILL.md", kind: "skill" }],
    iconUrl: null,
    color: null,
    tagline: null,
    authorName: null,
    homepageUrl: null,
    categories: [],
    accessSourceId: null,
    sharingScope: "company_only",
    publicShareToken: null,
    forkedFromSkillId: null,
    forkedFromCompanyId: null,
    starCount: 0,
    installCount: 0,
    forkCount: 0,
    currentVersionId: null,
    metadata: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeFakeDb(rows: unknown[]) {
  return {
    select: () => ({
      from: () => ({
        where: async () => rows,
      }),
    }),
  } as unknown as Parameters<typeof backfillLegacySkillVersions>[0];
}

describe("backfillLegacySkillVersions", () => {
  it("commits initial Legacy conversion versions across companies and skips linked local_path skills", async () => {
    const githubRow = makeLegacySkillRow({ id: "skill-gh", companyId: "co-1", key: "acme/repo/gh", sourceType: "github" });
    const managedLocalRow = makeLegacySkillRow({
      id: "skill-ml",
      companyId: "co-2",
      key: "company/co-2/copied",
      sourceType: "local_path",
      metadata: { sourceKind: "managed_local" },
    });
    const bundledRow = makeLegacySkillRow({
      id: "skill-bundled",
      companyId: "co-1",
      key: "paperclipai/paperclip/find-skills",
      sourceType: "local_path",
      metadata: { sourceKind: "paperclip_bundled" },
    });
    const linkedLocalRow = makeLegacySkillRow({
      id: "skill-linked",
      companyId: "co-1",
      key: "local/linked",
      sourceType: "local_path",
      sourceLocator: "/tmp/linked",
      metadata: null,
    });
    const convertSkill = vi.fn(async () => {});

    const result = await backfillLegacySkillVersions(
      makeFakeDb([githubRow, managedLocalRow, bundledRow, linkedLocalRow]),
      { convertSkill },
    );

    expect(result).toEqual({
      scanned: 3,
      converted: 3,
      failed: [],
    });
    expect(convertSkill).toHaveBeenCalledTimes(3);
    expect(convertSkill).toHaveBeenCalledWith(expect.objectContaining({ id: "skill-gh", companyId: "co-1" }));
    expect(convertSkill).toHaveBeenCalledWith(expect.objectContaining({ id: "skill-ml", companyId: "co-2" }));
    expect(convertSkill).toHaveBeenCalledWith(expect.objectContaining({ id: "skill-bundled", companyId: "co-1" }));
  });

  it("leaves unconvertible skills unconverted and continues processing the rest", async () => {
    const brokenRow = makeLegacySkillRow({
      id: "skill-missing",
      companyId: "co-1",
      key: "paperclipai/paperclip/paperclip-dev",
      sourceType: "local_path",
      metadata: { sourceKind: "paperclip_bundled" },
    });
    const healthyRow = makeLegacySkillRow({
      id: "skill-url",
      companyId: "co-2",
      key: "company/co-2/url-skill",
      sourceType: "url",
    });
    const convertSkill = vi.fn(async (skill: { id: string }) => {
      if (skill.id === "skill-missing") {
        throw new Error("No SKILL.md file was found in /tmp/skills/paperclip-dev.");
      }
    });

    const result = await backfillLegacySkillVersions(makeFakeDb([brokenRow, healthyRow]), { convertSkill });

    expect(result).toEqual({
      scanned: 2,
      converted: 1,
      failed: [
        {
          companyId: "co-1",
          skillId: "skill-missing",
          key: "paperclipai/paperclip/paperclip-dev",
          reason: "No SKILL.md file was found in /tmp/skills/paperclip-dev.",
        },
      ],
    });
    expect(convertSkill).toHaveBeenCalledTimes(2);
  });
});
