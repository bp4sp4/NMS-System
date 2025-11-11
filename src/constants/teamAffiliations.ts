export const specialBranches = new Set(["경영지원본부", "브랜드마케팅본부"]);

export const teamLeaderMap: Record<string, string> = {
  "장은혜": "장은혜",
  "서인식": "장은혜",
  "신푸른": "장은혜",
  "강도연": "장은혜",
  "강보람": "장은혜",
  "권성범": "장은혜",
  "김정원": "장은혜",
  "김하준": "장은혜",
  "오상훈": "장은혜",
  "윤수경": "장은혜",
  "이재준": "장은혜",
  "임주영": "장은혜",
  "조상현": "장은혜",
  "조성혁": "장은혜",
  "홍성찬": "장은혜",
  "이하은": "이하은",
  "이영조": "이하은",
  "이준구": "이하은",
  "김채완": "김채완",
  "조민서": "김채완",
  "김정현": "김채완",
  "배상욱": "배상욱",
  "박서연": "배상욱",
  "장윤희": "배상욱",
};

export const getTeamLeader = (name: string) => {
  if (!name) return "-";
  return teamLeaderMap[name.trim()] ?? "-";
};

export const getUserAffiliation = (user: { name: string; branch?: string | null }) => {
  const branch = user.branch?.trim();
  if (branch && specialBranches.has(branch)) {
    return branch;
  }
  return getTeamLeader(user.name);
};

export const buildAffiliationOptions = <T extends { name: string; branch?: string | null }>(
  users: T[]
) => {
  const affiliations = new Set<string>();
  users.forEach((user) => {
    const affiliation = getUserAffiliation(user);
    if (affiliation !== "-" && affiliation.trim() !== "") {
      affiliations.add(affiliation);
    }
  });
  return Array.from(affiliations).sort((a, b) => a.localeCompare(b));
};

