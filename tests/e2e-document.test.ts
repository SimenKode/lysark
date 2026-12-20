// The HTML file is the lecturer's document (the owner, 20.12.2026): it is
// opened, edited and saved as one file, and what Lysark keeps behind it is
// never asked about. Runs the built program from the start page: open, save,
// close and open again, a file that is moved, copied or changed elsewhere,
// «Lagre som», the manuscript that is left out, and the tidying of work
// folders nothing uses. Needs `npm run build` first.
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newProject, newScene } from '../src/shared/format/factory';
import { encodeWav } from '../src/shared/audio/wav';
import type { Project } from '../src/shared/format/schema';
import { htmlFile, projectIn } from './fixtures/htmlFile';
import { OFFLINE } from './fixtures/offline';
import { workFolderOf, workFolders } from './fixtures/workFolder';

const root = resolve(__dirname, '..');
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));
const packaged = process.env.LYSARK_APP;
const ffmpeg = join(
  root,
  'vendor/ffmpeg',
  process.platform === 'win32' ? 'win32-x64/ffmpeg.exe' : 'linux-x64/ffmpeg',
);

/** What the dialogs were asked, and what they answer next. */
interface Asked {
  open: number;
  save: string[];
  boxes: Array<{ message: string; buttons: string[] }>;
  trashed: string[];
}

function lecture(title: string): Project {
  const project = newProject(title);
  const a = newScene('title', 'Lysark A');
  a.script = 'Manus A';
  const b = newScene('content', 'Lysark B');
  b.script = 'Manus B';
  project.scenes.push(a, b);
  return project;
}

describe.skipIf(!built)('the HTML file as the document, end to end', () => {
  let work: string;
  let userData: string;
  let app: ElectronApplication;
  let page: Page;

  const start = async (): Promise<void> => {
    const args = [OFFLINE, `--user-data-dir=${userData}`];
    app = await electron.launch({
      ...(packaged ? { executablePath: packaged, args } : { args: [root, ...args] }),
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    page = await app.firstWindow();
    await page.waitForSelector('.welcome');
  };
  const stop = async (): Promise<void> => {
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
  };
  /** Makes the dialogs answer with these, and forgets what was asked before. */
  const answer = (next: { open?: string; save?: string; button?: number }): Promise<void> =>
    app.evaluate(({ dialog, shell }, to) => {
      const asked: Asked = { open: 0, save: [], boxes: [], trashed: [] };
      (globalThis as unknown as { asked: Asked }).asked = asked;
      dialog.showOpenDialog = async () => {
        asked.open += 1;
        return to.open
          ? { canceled: false, filePaths: [to.open] }
          : { canceled: true, filePaths: [] };
      };
      dialog.showSaveDialog = (async (_window: unknown, options: { defaultPath?: string }) => {
        asked.save.push(options.defaultPath ?? '');
        return to.save ? { canceled: false, filePath: to.save } : { canceled: true, filePath: '' };
      }) as unknown as typeof dialog.showSaveDialog;
      dialog.showMessageBoxSync = ((_window: unknown, options: Asked['boxes'][number]) => {
        asked.boxes.push({ message: options.message, buttons: options.buttons });
        return to.button ?? 0;
      }) as unknown as typeof dialog.showMessageBoxSync;
      shell.trashItem = async (path) => {
        asked.trashed.push(path);
      };
    }, next);
  const asked = (): Promise<Asked> =>
    app.evaluate(() => (globalThis as unknown as { asked: Asked }).asked);
  const fileMenu = (label: string): Promise<void> =>
    app.evaluate(({ Menu }, text) => {
      const file = Menu.getApplicationMenu()!.items.find((item) => item.label === 'Fil')!;
      file.submenu!.items.find((item) => item.label === text)!.click();
    }, label);
  const title = () => page.locator('.project-title');
  const look = (): Promise<string | undefined> =>
    page.evaluate(() => document.documentElement.dataset.look);
  const saveButton = () => page.locator('.topbar').getByRole('button', { name: /^Lagre/ });
  const saveNow = async (): Promise<void> => {
    await saveButton().click();
    await expect.poll(() => saveButton().textContent(), { timeout: 30_000 }).toBe('Lagret');
  };
  const openFile = async (file: string, shown: string): Promise<void> => {
    await answer({ open: file });
    await fileMenu('Åpne HTML-fil …');
    await expect.poll(() => page.locator('.file-name').textContent()).toBe(shown);
  };
  const inFile = (file: string): Project => projectIn(readFileSync(file, 'utf8'));
  const markIn = (file: string): string =>
    /name="lysark-lagring" content="([^"]+)"/.exec(readFileSync(file, 'utf8'))![1]!;
  const at = (name: string): string => join(work, name);

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'lysark-dokument-'));
    userData = join(work, 'userdata');
    writeFileSync(at('Forelesning.html'), htmlFile(lecture('Første')));
    await start();
  }, 60_000);

  afterAll(async () => {
    await stop();
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it('puts the HTML file first on the start page, and the import below it', async () => {
    const buttons = await page.locator('.welcome button').allTextContents();
    expect(buttons).toEqual([
      'Åpne HTML-fil',
      'Ny forelesning',
      'Innstillinger',
      'Importer PowerPoint',
      'Importer PDF',
    ]);
    // Neutral until a lecture in USN's style is open.
    expect(await look()).toBe('neutral');
    expect(await page.title()).toBe('Lysark');
  });

  it('opens a file, saves in the same file, and asks for nothing but the file', async () => {
    const file = at('Forelesning.html');
    await answer({ open: file });
    await page.getByRole('button', { name: 'Åpne HTML-fil' }).click();
    await page.waitForSelector('.scene-item');
    expect(await page.locator('.file-name').textContent()).toBe('Forelesning.html');
    expect(await page.locator('.scene-item').count()).toBe(2);
    expect(await look()).toBe('neutral');

    await title().fill('Endret');
    await saveNow();
    expect(inFile(file).meta.title).toBe('Endret');
    expect(await asked()).toMatchObject({ open: 1, save: [], boxes: [] });
    // One work folder, that knows the file and how it was written.
    expect(workFolders(userData)).toEqual([
      { dir: workFolderOf(userData, file), file, mark: markIn(file) },
    ]);
    // The mark is new each time the file is written, and no half file is left.
    const before = markIn(file);
    await title().fill('Endret igjen');
    await saveNow();
    expect(markIn(file)).not.toBe(before);
    expect(readdirSync(work).sort()).toEqual(['Forelesning.html', 'userdata']);
  });

  it('wears USN’s colours only while the lecture has USN’s style', async () => {
    const choose = async (name: RegExp): Promise<void> => {
      await page.getByRole('button', { name: 'Innstillinger' }).click();
      await page.getByRole('radio', { name }).click();
      await page.keyboard.press('Escape');
    };
    await choose(/^USN/);
    await expect.poll(look).toBe('usn');
    await choose(/^Lys/);
    await expect.poll(look).toBe('neutral');
    await saveNow();
  });

  it('finds the lecture again on the start page, as it was left', async () => {
    await stop();
    await start();
    const recent = page.locator('.recent .link-button');
    expect(await recent.allTextContents()).toEqual(['Forelesning.html']);
    await answer({});
    await recent.first().click();
    await page.waitForSelector('.scene-item');
    expect(await title().inputValue()).toBe('Endret igjen');
    expect(await page.locator('.script-panel textarea').inputValue()).toBe('Manus A');
    expect(await asked()).toMatchObject({ open: 0, save: [], boxes: [] });
    expect(workFolders(userData)).toHaveLength(1);
  }, 60_000);

  it('follows a file that is moved, and gives a copy a folder of its own', async () => {
    const dir = workFolderOf(userData, at('Forelesning.html'));
    renameSync(at('Forelesning.html'), at('Nytt navn.html'));
    await openFile(at('Nytt navn.html'), 'Nytt navn.html');
    expect(workFolders(userData).map((f) => [f.dir, f.file])).toEqual([
      [dir, at('Nytt navn.html')],
    ]);

    copyFileSync(at('Nytt navn.html'), at('Kopi.html'));
    await openFile(at('Kopi.html'), 'Kopi.html');
    expect(workFolders(userData)).toHaveLength(2);
    expect(workFolderOf(userData, at('Kopi.html'))).not.toBe(dir);
    const original = readFileSync(at('Nytt navn.html'));
    await title().fill('Bare i kopien');
    await saveNow();
    expect(inFile(at('Kopi.html')).meta.title).toBe('Bare i kopien');
    expect(readFileSync(at('Nytt navn.html')).equals(original)).toBe(true);
    // The one it was copied from opens as it was.
    await openFile(at('Nytt navn.html'), 'Nytt navn.html');
    expect(await title().inputValue()).toBe('Endret igjen');
  });

  it('never writes over what has been changed elsewhere without asking', async () => {
    const file = at('Nytt navn.html');
    const elsewhere = htmlFile(lecture('Fra en annen maskin'), {}, 'ffffffffffffffff');
    writeFileSync(file, elsewhere);
    await title().fill('Her hos meg');

    // «Avbryt»: the file stays as it was made elsewhere, and what is here is not lost.
    await answer({ button: 2 });
    await saveButton().click();
    await expect.poll(async () => (await asked()).boxes.length).toBe(1);
    expect((await asked()).boxes[0]).toEqual({
      message: 'Nytt navn.html er endret et annet sted siden du åpnet den.',
      buttons: ['Lagre som ny fil', 'Skriv over', 'Avbryt'],
    });
    expect(readFileSync(file, 'utf8')).toBe(elsewhere);
    expect(await title().inputValue()).toBe('Her hos meg');
    expect(await saveButton().textContent()).not.toBe('Lagret');

    // «Lagre som ny fil»: both are kept.
    await answer({ button: 0, save: at('Min.html') });
    await saveButton().click();
    await expect.poll(() => page.locator('.file-name').textContent()).toBe('Min.html');
    expect(inFile(at('Min.html')).meta.title).toBe('Her hos meg');
    expect(readFileSync(file, 'utf8')).toBe(elsewhere);

    // Opened again, the file is what counts, not what lay here.
    await openFile(file, 'Nytt navn.html');
    expect(await title().inputValue()).toBe('Fra en annen maskin');

    // «Skriv over» does what it says.
    writeFileSync(file, htmlFile(lecture('Tredje'), {}, 'eeeeeeeeeeeeeeee'));
    await title().fill('Skrevet over');
    await answer({ button: 1 });
    await saveNow();
    expect(inFile(file).meta.title).toBe('Skrevet over');
  });

  it('saves under a new name with «Lagre som», and goes on in the new file', async () => {
    const old = readFileSync(at('Nytt navn.html'));
    await title().fill('Ny utgave');
    await answer({ save: at('Utgave 2') });
    await fileMenu('Lagre som …');
    // The ending is added when the lecturer leaves it out.
    await expect.poll(() => page.locator('.file-name').textContent()).toBe('Utgave 2.html');
    expect(inFile(at('Utgave 2.html')).meta.title).toBe('Ny utgave');
    expect(readFileSync(at('Nytt navn.html')).equals(old)).toBe(true);
    await title().fill('Ny utgave, rettet');
    await saveNow();
    expect(inFile(at('Utgave 2.html')).meta.title).toBe('Ny utgave, rettet');
    expect(readFileSync(at('Nytt navn.html')).equals(old)).toBe(true);
  });

  it('leaves the manuscript out of the file when the lecturer says so, and keeps it here', async () => {
    const file = at('Utgave 2.html');
    expect(inFile(file).scenes.map((s) => s.script)).toEqual(['Manus A', 'Manus B']);
    await page.getByRole('button', { name: 'Innstillinger' }).click();
    const box = page.getByRole('checkbox', { name: /^Ta med manuset i HTML-fila/ });
    expect(await box.isChecked()).toBe(true);
    await box.click();
    await page.keyboard.press('Escape');
    await saveNow();
    expect(readFileSync(file, 'utf8')).not.toContain('Manus A');
    expect(inFile(file).scenes.map((s) => s.script)).toEqual(['', '']);
    // On this machine it is still there.
    await openFile(at('Min.html'), 'Min.html');
    await openFile(file, 'Utgave 2.html');
    expect(await page.locator('.script-panel textarea').inputValue()).toBe('Manus A');
  });

  it('moves work folders no file needs to the waste bin, after asking, and no other', async () => {
    const gone = workFolderOf(userData, at('Kopi.html'));
    rmSync(at('Kopi.html'));
    const before = workFolders(userData);
    const needed = [at('Nytt navn.html'), at('Min.html'), at('Utgave 2.html')];

    await answer({ button: 1 });
    await fileMenu('Rydd i gamle arbeidsmapper …');
    await expect.poll(async () => (await asked()).boxes.length).toBe(1);
    expect((await asked()).boxes[0]!.buttons).toEqual(['Legg i papirkurven', 'Avbryt']);
    expect((await asked()).trashed).toEqual([]);

    await answer({ button: 0 });
    await fileMenu('Rydd i gamle arbeidsmapper …');
    await expect.poll(async () => (await asked()).trashed.length).toBeGreaterThan(0);
    const { trashed } = await asked();
    expect(trashed).toContain(gone);
    // Every file that is still there keeps its folder.
    for (const file of needed) {
      const folder = before.find((f) => f.file === file && f.mark === markIn(file))!;
      expect(trashed).not.toContain(folder.dir);
    }
  });

  it.skipIf(!existsSync(ffmpeg))(
    'makes the sound of a slide once, and not again when only the text has changed',
    async () => {
      const voice = new Float32Array(48_000 * 2);
      for (let i = 0; i < voice.length; i++)
        voice[i] = 0.3 * Math.sin((2 * Math.PI * 440 * i) / 48_000);
      const wav = new Uint8Array(encodeWav(voice));
      // A recording lies in the work folder, as one made in the recording window would.
      const dir = workFolderOf(userData, at('Utgave 2.html'));
      const stored = JSON.parse(readFileSync(join(dir, 'prosjekt.json'), 'utf8')) as Project;
      await openFile(at('Min.html'), 'Min.html');
      writeFileSync(join(dir, 'media', 'stemme.wav'), wav);
      stored.assets['a_stemme'] = {
        kind: 'audio',
        file: 'media/stemme.wav',
        mime: 'audio/wav',
        bytes: wav.byteLength,
        name: 'stemme.wav',
      };
      stored.scenes[0]!.audio = {
        clips: [{ id: 'k_1', kind: 'sound', asset: 'a_stemme', from: 0, to: 2 }],
      };
      writeFileSync(join(dir, 'prosjekt.json'), JSON.stringify(stored));
      await openFile(at('Utgave 2.html'), 'Utgave 2.html');

      await title().fill('Med stemme');
      await saveNow();
      const cache = join(dir, 'lyd-til-html');
      const kept = readdirSync(cache);
      expect(kept).toHaveLength(1);
      const made = statSync(join(cache, kept[0]!)).mtimeMs;
      await title().fill('Med stemme, ny tittel');
      await saveNow();
      expect(readdirSync(cache)).toEqual(kept);
      expect(statSync(join(cache, kept[0]!)).mtimeMs).toBe(made);
      // The voice is in the file, and the recording itself only here.
      const sound = Object.values(inFile(at('Utgave 2.html')).assets).filter(
        (asset) => asset.kind === 'audio',
      );
      expect(sound.map((asset) => asset.mime)).toEqual(['audio/mp4']);
    },
    60_000,
  );
});
