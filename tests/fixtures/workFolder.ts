// Finds the work folder Lysark keeps for an HTML file. The lecturer never
// has to know where it is; the tests look in it to see what was saved.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** The work folders in the settings folder, each with the HTML file it belongs to. */
export function workFolders(userData: string): Array<{ dir: string; file: string; mark: string }> {
  const root = join(userData, 'arbeid');
  if (!existsSync(root)) return [];
  return readdirSync(root).flatMap((name) => {
    const link = join(root, name, 'html-fil.json');
    if (!existsSync(link)) return [];
    const { file, mark } = JSON.parse(readFileSync(link, 'utf8')) as { file: string; mark: string };
    return [{ dir: join(root, name), file, mark }];
  });
}

/** The work folder of an HTML file, or a path that does not exist. */
export function workFolderOf(userData: string, html: string): string {
  return (
    workFolders(userData).find((folder) => folder.file === html)?.dir ??
    join(userData, 'finnes-ikke')
  );
}
