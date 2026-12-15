/** Small DOM-free helpers shared by the studio views (download() needs the DOM). */

export function trunc(s: unknown, n: number): string {
  const str = String(s ?? '');
  return str.length > n ? str.slice(0, n - 1) + '…' : str;
}

/** File-name-safe slug from a page URL, used to name downloads. */
export function slug(url: string | undefined): string {
  try {
    const u = new URL(url || '');
    return (
      (u.hostname + u.pathname)
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60) || 'page'
    );
  } catch {
    return 'page';
  }
}

/** Saves text as a file via a temporary blob: link. */
export function download(text: string, name: string, type: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}
