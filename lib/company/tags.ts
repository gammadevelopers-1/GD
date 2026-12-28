export const TAG_MAX = 40;

// "all" is what someone can pick, "own" the ones people made and can delete.
export type Tags = { all: string[]; own: string[] };

// A tag with the name of a project is that project.
export function tagsOf(projects: string[], saved: string[]): Tags {
  const spelled = new Map(saved.map((name) => [name.toLowerCase(), name]));
  const names = projects.map((name) => spelled.get(name.toLowerCase()) ?? name);
  const own = saved.filter((name) => !names.includes(name));
  return { all: [...names, ...own], own };
}

export const cleanTag = (tag: unknown) =>
  String(tag ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TAG_MAX)
    .trim();
