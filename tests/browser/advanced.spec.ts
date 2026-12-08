import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { demoProject } from '../../src/demo';
import { addCode, assignQuote, exportProject, type Project } from '../../src/model';
function fixture() {
  const p = demoProject(true);
  const a = addCode(p, 'Being present'),
    b = addCode(p, 'Finding a way in');
  for (let i = 0; i < 2; i++) {
    const t = p.transcripts[i],
      turn = t.turns[1];
    assignQuote(p, t.id, turn.id, turn.start, turn.end, [i ? a.id : b.id]);
  }
  return p;
}
async function importFixture(page: Page, p: Project = fixture()) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open a project backup' }).click();
  await page
    .getByLabel('Project backup file')
    .setInputFiles({ name: 'synthetic.margin.json', mimeType: 'application/json', buffer: Buffer.from(exportProject(p)) });
  await page.getByRole('button', { name: 'Import project', exact: true }).click();
  await page.getByRole('button', { name: 'Transcripts', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'A visit to the neighborhood library' })).toBeVisible();
  return p;
}
async function bench(page: Page, panel?: string) {
  if (panel === 'Restore points') {
    await page.getByRole('button', { name: 'History', exact: true }).click();
    return;
  }
  await page.getByRole('button', { name: 'Codes', exact: true }).click();
  if (panel) await page.getByRole('navigation', { name: 'Workbench tools' }).getByRole('button', { name: panel, exact: true }).click();
}
async function createCode(page: Page, name: string) {
  for (let i = 0; i < 3 && (await page.locator('dialog[open]').count()); i++) await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Transcripts', exact: true }).click();
  await page.getByRole('button', { name: 'Create a code', exact: true }).click();
  await page.getByLabel('Code name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Create code', exact: true }).click();
}
async function stored(page: Page) {
  return await page.evaluate(
    async () =>
      await new Promise<Record<string, any>>((resolve, reject) => {
        const r = indexedDB.open('ceal-margin-local', 1);
        r.onsuccess = () => {
          const db = r.result,
            tx = db.transaction('workspace'),
            out: Record<string, any> = {};
          const c = tx.objectStore('workspace').openCursor();
          c.onsuccess = () => {
            if (c.result) {
              out[String(c.result.key)] = c.result.value;
              c.result.continue();
            }
          };
          tx.oncomplete = () => {
            db.close();
            resolve(out);
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
  );
}
async function putRaw(page: Page, key: string, value: any) {
  await page.evaluate(
    async ({ key, value }) =>
      await new Promise<void>((resolve, reject) => {
        const r = indexedDB.open('ceal-margin-local', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('workspace');
        r.onsuccess = () => {
          const db = r.result,
            tx = db.transaction('workspace', 'readwrite');
          tx.objectStore('workspace').put(value, key);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
    { key, value },
  );
}
async function backup(page: Page) {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Project backup Lossless' }).click()]);
  const raw = await readFile((await dl.path())!, 'utf8');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  return JSON.parse(raw);
}

test('rich code guidance and chosen examples persist and export', async ({ page }) => {
  await importFixture(page);
  await bench(page);
  await page.getByRole('button', { name: 'Define Being present' }).click();
  await page.getByText('Add guidance & examples (optional)', { exact: true }).click();
  await page.getByLabel('What does this code mean').fill('My definition of being able to stay.');
  await page.getByLabel('Include when', { exact: true }).fill('The speaker describes staying or participating.');
  await page.getByLabel('Exclude when', { exact: true }).fill('Transport alone, without reference to participation.');
  await page.locator('.quote-picker input').check();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.locator('.definition-card').filter({ hasText: 'Being present' })).toContainText('speaker describes staying');
  await page.screenshot({ path: 'screenshots/09-codebook-desktop.png', fullPage: true });
  await page.reload();
  await bench(page);
  const p = await backup(page);
  expect(p.codes[0].exampleQuoteIds).toEqual([p.quotes[1].id]);
  expect(p.codes[0].inclusion).toContain('speaker describes');
});

test('comparison memo preserves links; cancelled navigation never submits a draft', async ({ page }) => {
  await importFixture(page);
  await bench(page, 'Compare');
  await expect(page.locator('.comparison-grid .evidence blockquote')).toHaveCount(2);
  await expect(page.locator('.comparison-grid .quote-context[open]')).toHaveCount(2);
  await page.screenshot({ path: 'screenshots/10-comparison-desktop.png', fullPage: true });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Write comparison memo' }).click();
  await page.getByLabel('Memo title').fill('My comparison question');
  await page.getByLabel('Your comparison', { exact: true }).fill('What changed when each person felt able to take part?');
  await page.getByRole('button', { name: 'Save comparison memo' }).click();
  await page.getByRole('button', { name: 'Memos', exact: true }).click();
  await page.locator('.memo-card').click();
  await page.getByLabel('Your words').fill('An unsaved revision');
  await page.getByText('2 linked participant quotes', { exact: true }).click();
  page.once('dialog', d => d.dismiss());
  await page.getByRole('dialog').getByRole('button', { name: 'View in transcript' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('Your words')).toHaveValue('An unsaved revision');
  let saved = (await stored(page)).current.projects[0];
  expect(saved.memos[0].body).not.toBe('An unsaved revision');
  expect(saved.memos[0].quoteIds).toHaveLength(2);
  await page.getByRole('button', { name: 'Save memo', exact: true }).click();
  saved = await backup(page);
  expect(saved.memos[0].body).toBe('An unsaved revision');
});

test('manual groups, code merges, quote removal and restore preserve reference integrity', async ({ page }) => {
  await importFixture(page);
  await bench(page, 'Themes');
  await page.getByRole('button', { name: 'New grouping' }).click();
  await page.getByLabel('Grouping title').fill('My question about taking part');
  await page.getByLabel('How are you using this?').selectOption('theme');
  await page.getByLabel('Your working note').fill('These two passages may connect. I want to revisit their differences.');
  await page.locator('fieldset').first().getByRole('checkbox').first().check();
  await page.locator('fieldset').first().getByRole('checkbox').last().check();
  await page.locator('.quote-picker input').first().check();
  await page.locator('.quote-picker input').last().check();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Save grouping' }).click();
  await page.getByText('2 linked quotes', { exact: true }).click();
  await page.screenshot({ path: 'screenshots/11-theme-links-desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Transcripts' }).click();
  await page.getByRole('button', { name: 'Edit code Being present' }).click();
  await page.getByText('Merge into another code', { exact: true }).click();
  await page.getByLabel('Keep this code').selectOption({ label: 'Finding a way in' });
  await page.getByRole('button', { name: 'Merge “Being present”' }).click();
  let p = await backup(page);
  expect(p.themes[0].codeIds).toHaveLength(1);
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await page.getByRole('button', { name: 'All quotes', exact: true }).click();
  await page.getByRole('button', { name: 'Remove quote' }).first().click();
  p = await backup(page);
  expect(p.themes[0].quoteIds).toHaveLength(1);
  await page.reload();
  await bench(page, 'Restore points');
  await page.getByRole('button', { name: 'Review restore' }).first().click();
  await expect(page.getByRole('dialog').last()).toContainText('Saved version');
  await page.getByRole('button', { name: 'Restore this version' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  p = await backup(page);
  expect(p.quotes).toHaveLength(2);
  expect(p.themes[0].quoteIds).toHaveLength(2);
  await page.reload();
  expect((await backup(page)).themes).toEqual(p.themes);
});

test('coding map scopes speakers by source and resolves each count to exact evidence', async ({ page }) => {
  await importFixture(page);
  await bench(page, 'Coding map');
  await expect(page.locator('.coding-matrix tbody tr')).toHaveCount(2);
  const details = page.locator('details').filter({ hasText: 'How quotes are counted' });
  await expect(details).not.toHaveAttribute('open', '');
  await details.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(details.getByText(/Overlapping passages count separately/)).toBeVisible();
  await page.keyboard.press('Enter');
  await page.locator('.coding-matrix td .has-quotes').first().click();
  await expect(page.getByRole('dialog').locator('.evidence')).toHaveCount(1);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.locator('.coding-matrix td button').filter({ hasText: /^0$/ }).first().click();
  await expect(page.getByRole('dialog')).toContainText('No quotes from this speaker');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.screenshot({ path: 'screenshots/12-coding-map-desktop.png', fullPage: true });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export map' }).click()]);
  expect(await readFile((await dl.path())!, 'utf8')).toContain('speaker_label_in_source');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('a map without codes offers to create the first code', async ({ page }) => {
  await importFixture(page, demoProject());
  await bench(page, 'Coding map');
  await expect(page.getByRole('table')).toHaveCount(0);
  await page.getByRole('button', { name: 'New code', exact: true }).click();
  await page.getByLabel('Code name', { exact: true }).fill('Travel');
  await page.getByRole('button', { name: 'Create code', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Travel' })).toBeVisible();
});

test('v1 migration is nonmutating until save, atomic on failure, and preserves downloadable original', async ({ page }) => {
  await page.goto('/');
  const legacy: any = fixture();
  legacy.version = 1;
  delete legacy.themes;
  legacy.codes.forEach((c: any) => {
    delete c.inclusion;
    delete c.exclusion;
    delete c.exampleQuoteIds;
  });
  const original = { projects: [legacy], activeId: legacy.id, revision: 'legacy-revision' };
  await putRaw(page, 'current', original);
  await page.reload();
  await page.getByRole('button', { name: 'Transcripts', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'A visit to the neighborhood library' })).toBeVisible();
  expect((await stored(page)).current).toEqual(original);
  await page.evaluate(() => {
    const originalPut = IDBObjectStore.prototype.put;
    (window as any).restorePut = () => {
      IDBObjectStore.prototype.put = originalPut;
    };
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'current') {
        this.transaction.abort();
        throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
      }
      return originalPut.call(this, value, key);
    };
  });
  await createCode(page, 'First upgrade change');
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Nothing was changed');
  let raw = await stored(page);
  expect(raw.current).toEqual(original);
  expect(raw[`v1:${legacy.id}`]).toBeUndefined();
  expect(raw[`history:${legacy.id}`]).toBeUndefined();
  await page.evaluate(() => (window as any).restorePut());
  await page.getByRole('button', { name: 'Create code', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  raw = await stored(page);
  expect(raw.current.projects[0].version).toBe(3);
  expect(raw[`v1:${legacy.id}`]).toEqual(legacy);
  await bench(page, 'Restore points');
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download pre-upgrade backup' }).click(),
  ]);
  expect(JSON.parse(await readFile((await dl.path())!, 'utf8'))).toEqual(legacy);
  await page.screenshot({ path: 'screenshots/13-restore-points-desktop.png', fullPage: true });
});

test('restore conflict across tabs cannot overwrite newer work or add a misleading checkpoint', async ({ page, context }) => {
  await importFixture(page);
  await createCode(page, 'An earlier change');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const second = await context.newPage();
  await second.goto('/');
  await bench(second, 'Restore points');
  await second.getByRole('button', { name: 'Review restore' }).first().click();
  await createCode(page, 'Newer saved change');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const before = await stored(page);
  await second.getByRole('button', { name: 'Restore this version' }).click();
  await expect(second.getByRole('dialog').last().getByRole('alert').first()).toContainText('current version is unchanged');
  expect(await stored(page)).toEqual(before);
});

test('repeated submit saves once and corruption in history remains recoverable', async ({ page }) => {
  const p = await importFixture(page);
  await page.getByRole('button', { name: 'Create a code', exact: true }).click();
  await page.getByLabel('Code name', { exact: true }).fill('Once only');
  await page.getByRole('button', { name: 'Create code', exact: true }).evaluate(el => {
    (el as HTMLButtonElement).click();
    (el as HTMLButtonElement).click();
  });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  let raw = await stored(page);
  expect(raw.current.projects[0].codes.filter((c: any) => c.name === 'Once only')).toHaveLength(1);
  expect(raw[`history:${p.id}`]).toHaveLength(1);
  await putRaw(page, `history:${p.id}`, [
    ...raw[`history:${p.id}`],
    { id: 'bad-point', label: 'Corrupt synthetic', createdAt: p.createdAt, project: { format: 'wrong' } },
  ]);
  await bench(page, 'Restore points');
  await expect(page.locator('dialog .error')).toContainText('raw data is preserved');
  await createCode(page, 'Healthy save after damaged history');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  raw = await stored(page);
  expect(Object.keys(raw).some(k => k.startsWith(`history-corrupt:${p.id}:`))).toBe(true);
  await bench(page, 'Restore points');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download history recovery' }).click()]);
  expect(await readFile((await dl.path())!, 'utf8')).toContain('bad-point');
});

test('history rolls at twenty and current state survives quota abort', async ({ page }) => {
  test.setTimeout(60000);
  const p = await importFixture(page);
  for (let i = 0; i < 23; i++) {
    await createCode(page, `Synthetic revision ${i}`);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  let raw = await stored(page);
  expect(raw[`history:${p.id}`]).toHaveLength(20);
  expect(raw.current.projects[0].codes).toHaveLength(25);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (String(key).startsWith('history:')) {
        this.transaction.abort();
        throw new DOMException('Synthetic history quota failure', 'QuotaExceededError');
      }
      return put.call(this, value, key);
    };
  });
  await createCode(page, 'Must not persist');
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Nothing was changed');
  expect(await stored(page)).toEqual(raw);
  await page.reload();
  expect((await backup(page)).codes).toHaveLength(25);
});

test('workbench keyboard, dark and phone layouts', async ({ page }) => {
  await importFixture(page);
  await bench(page, 'Compare');
  await page.getByRole('button', { name: 'Display settings' }).click();
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'screenshots/15-comparison-phone-dark.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Display settings' }).click();
  await page.getByRole('radio', { name: 'Light' }).check();
  await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Workbench tools' }).getByRole('button', { name: 'Themes', exact: true }).click();
  await page.getByRole('button', { name: 'New grouping' }).click();
  await page.screenshot({ path: 'screenshots/16-group-editor-phone.png', fullPage: true });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('navigation', { name: 'Workbench tools' }).getByRole('button', { name: 'Coding map', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('large and malformed backup imports keep existing workspace intact', async ({ page }) => {
  await importFixture(page);
  const before = await stored(page);
  await page.getByRole('button', { name: 'Open project menu' }).click();
  await page.getByRole('button', { name: 'Import backup', exact: true }).click();
  await page
    .getByLabel('Project backup file')
    .setInputFiles({ name: 'oversized.margin.json', mimeType: 'application/json', buffer: Buffer.alloc(16_000_001, 120) });
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('too large');
  await expect(page.getByRole('button', { name: 'Import project', exact: true })).toBeDisabled();
  const invalid: any = fixture();
  invalid.themes = [{ id: 'bad', author: 'model', quoteIds: ['missing'] }];
  await page
    .getByLabel('Project backup file')
    .setInputFiles({ name: 'invalid.margin.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)) });
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Invalid project');
  expect(await stored(page)).toEqual(before);
});

test('legacy v2 upgrade archives the valid original and preserves duplicate-ID corruption separately', async ({ page }) => {
  await page.goto('/');
  const legacy: any = fixture();
  legacy.version = 2;
  delete legacy.boardGroups;
  delete legacy.comments;
  const duplicate = structuredClone(legacy);
  duplicate.name = 'Duplicate should not replace the original';
  await putRaw(page, 'current', { projects: [legacy, duplicate], activeId: legacy.id, revision: 'v2-legacy' });
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('1 project(s)');
  await createCode(page, 'A safe schema upgrade');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  let raw = await stored(page);
  expect(raw[`v2:${legacy.id}`]).toEqual(legacy);
  expect(raw.current.quarantined[0].raw.name).toBe(duplicate.name);
  await bench(page, 'Restore points');
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download pre-upgrade backup' }).click(),
  ]);
  expect(JSON.parse(await readFile((await dl.path())!, 'utf8'))).toEqual(legacy);
  await createCode(page, 'Another edit');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  raw = await stored(page);
  expect(raw[`v2:${legacy.id}`]).toEqual(legacy);
});
