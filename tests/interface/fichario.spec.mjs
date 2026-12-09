import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('marca uma carta, vira a página e restaura o backup JSON', async ({ page, context }, testInfo) => {
  // O HTML, CSS, JS e catálogo vêm do site real. Apenas os serviços externos são isolados.
  const origin = new URL(testInfo.project.use.baseURL).origin;
  await context.route('**/*', route => {
    const request = route.request();
    if (new URL(request.url()).origin === origin) return route.continue();
    if (request.resourceType() === 'image') {
      return route.fulfill({ contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="63" height="88"/>' });
    }
    if (request.url().endsWith('/en/sets')) return route.fulfill({ json: [] });
    return route.abort();
  });

  await page.goto('/');
  const pageLabel = page.locator('#pageLabel');
  await expect(pageLabel).toHaveText('Capa e página 1');
  await page.getByRole('button', { name: 'Cartas', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Adicionar cartas' });
  await picker.getByRole('searchbox', { name: 'Pesquisar cartas' }).fill('Pikachu on the Ball');
  await picker.getByRole('button', { name: /^Pikachu on the Ball\b/i }).first().click();
  await page.getByRole('dialog', { name: 'Você tem essa carta?' })
    .getByRole('button', { name: 'Não tenho', exact: true }).click();
  await picker.getByRole('button', { name: 'Adicionar 1 carta', exact: true }).click();

  const pocket = page.locator('.binder-pocket[data-slot-index="0"]');
  await pocket.getByRole('button', { name: 'FALTA', exact: true }).click();
  const owned = pocket.getByTitle('Tenho — clique para marcar como Falta');
  await expect(owned).toBeAttached();
  const image = pocket.locator('img');
  await expect(image).toHaveAttribute('alt', /Pikachu/i);
  const cardLabel = await image.getAttribute('alt');

  await page.getByRole('button', { name: 'Próxima página' }).click();
  await expect(pageLabel).toHaveText('Páginas 2-3');
  await expect(pocket).toHaveCount(0);
  await page.getByRole('button', { name: 'Página anterior' }).click();
  await expect(image).toHaveAttribute('alt', cardLabel);
  await expect(owned).toBeAttached();

  await page.locator('#toolsMenuBtn').click();
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar backup (.json)' }).click();
  const download = await downloadEvent;
  const backup = testInfo.outputPath('colecao.json');
  await download.saveAs(backup);
  const { slots } = JSON.parse(await readFile(backup, 'utf8'));
  expect(slots).toHaveLength(1);
  expect(slots[0]).toMatchObject({ name: expect.stringMatching(/Pikachu/i), owned: true });

  // Altera a coleção antes de importar para que um importador inoperante falhe no teste.
  await pocket.hover();
  await owned.click();
  await expect(pocket.getByRole('button', { name: 'FALTA' })).toBeVisible();
  const importLabel = page.getByText('Importar Coleção (.json)', { exact: true });
  if (!(await importLabel.isVisible())) await page.locator('#toolsMenuBtn').click();
  const chooserEvent = page.waitForEvent('filechooser');
  await importLabel.click();
  await (await chooserEvent).setFiles(backup);
  await expect(owned).toBeAttached();
  await page.reload();
  await expect(image).toHaveAttribute('alt', cardLabel);
  await expect(owned).toBeAttached();
});
