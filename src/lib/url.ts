/**
 * Prefixes an internal path with Astro's configured BASE_URL
 * so links and static assets work on both root domains and GitHub Pages subpaths.
 */
export function withBase(path: string): string {
  const rawBase = import.meta.env.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  if (!path || path === '/') return base;
  const cleanPath = path.startsWith('/') ? path.slice(1) : path;
  return `${base}${cleanPath}`;
}
