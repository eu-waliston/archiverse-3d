import { Browser, Page, expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const OX = 34, OY = 34, S = 40; // mesmas constantes do Editor2D
const stat = (p: Page) => p.getByTestId('stat');
const canvas2d = (p: Page) => p.locator('canvas[aria-label="Editor de planta 2D"]');
const at = async (p: Page, x: number, y: number) => { const b = (await canvas2d(p).boundingBox())!; return { x: b.x + OX + x * S, y: b.y + OY + y * S }; };
const tool = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click();
async function openLocal(p: Page) { await p.goto('/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.getByRole('button', { name: /sem conta/ }).click(); }
async function download3d(p: Page) {
  await expect(p.locator('[aria-label="Visualizador 3D"] canvas')).toBeVisible();
  const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exportar 3D (PNG)' }).click()]);
  return readFileSync((await d.path())!);
}
async function signup(p: Page, email: string) {
  await p.goto('/');
  await p.getByRole('button', { name: 'Criar uma conta' }).click();
  await p.getByLabel('Nome').fill('Ana'); await p.getByLabel('E-mail').fill(email); await p.getByLabel('Senha').fill('senha-segura-1');
  await p.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await expect(p.getByText('Olá, Ana')).toBeVisible();
}
async function newProject(p: Page, name: string) { await p.getByLabel('Nome do novo projeto').fill(name); await p.getByRole('button', { name: 'Criar projeto' }).click(); await expect(p.getByRole('button', { name: 'Exportar 3D (PNG)' })).toBeVisible(); }

test('local: gerar cômodo calcula a área útil e o 3D renderiza', async ({ page }) => {
  await openLocal(page);
  await expect(stat(page)).toContainText('0 cômodo(s)');
  const empty = await download3d(page);
  await tool(page, 'Gerar cômodo');
  await expect(stat(page)).toContainText('1 cômodo(s)');
  await expect(stat(page)).toContainText('18.67 m²'); // 4,85 × 3,85
  const withRoom = await download3d(page);
  expect(withRoom.subarray(0, 4).toString('hex')).toBe('89504e47'); // PNG válido
  expect(withRoom.length).toBeGreaterThan(empty.length + 2000); // a cena mudou de verdade
});

test('local: desenhar com o mouse fecha o contorno; porta e desfazer', async ({ page }) => {
  await openLocal(page);
  await tool(page, 'Parede');
  for (const [x, y] of [[1, 1], [5, 1], [5, 4], [1, 4], [1, 1]]) { const p = await at(page, x, y); await page.mouse.click(p.x, p.y); }
  await expect(stat(page)).toContainText('1 cômodo(s)');
  await expect(stat(page)).toContainText('4 paredes');
  await tool(page, 'Porta');
  const mid = await at(page, 3, 1); await page.mouse.click(mid.x, mid.y);
  await expect(page.getByLabel('Propriedades da abertura')).toBeVisible();
  await page.getByRole('button', { name: 'Desfazer' }).click(); // desfaz a porta
  await expect(page.getByLabel('Propriedades da abertura')).toHaveCount(0);
});

test('local: arrastar canto altera a área e UM desfazer restaura', async ({ page }) => {
  await openLocal(page);
  await tool(page, 'Gerar cômodo');
  await tool(page, 'Selecionar');
  const from = await at(page, 1, 1), to = await at(page, 0, 0);
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
  await page.mouse.up();
  await expect(stat(page)).not.toContainText('18.67 m²');
  await page.keyboard.press('Control+z');
  await expect(stat(page)).toContainText('18.67 m²');
});

test('local: propriedades valem só para a parede selecionada; comprimento e teto', async ({ page }) => {
  await openLocal(page);
  await tool(page, 'Gerar cômodo');
  await tool(page, 'Selecionar');
  const top = await at(page, 3.5, 1); await page.mouse.click(top.x, top.y);
  const insp = page.getByLabel('Propriedades da parede');
  await insp.getByLabel('Espessura').fill('0.3'); await insp.getByLabel('Espessura').press('Enter');
  const bottom = await at(page, 3.5, 5); await page.mouse.click(bottom.x, bottom.y);
  await expect(insp.getByLabel('Espessura')).toHaveValue('0.15'); // outra parede não mudou
  await page.mouse.click(top.x, top.y);
  await expect(insp.getByLabel('Espessura')).toHaveValue('0.3');
  await insp.getByLabel('Comprimento').fill('7'); await insp.getByLabel('Comprimento').press('Enter');
  await expect(insp.getByLabel('Comprimento')).toHaveValue('7');
});

test('local: móvel, pavimentos e persistência após recarregar', async ({ page }) => {
  await openLocal(page);
  await tool(page, 'Gerar cômodo');
  await tool(page, 'Móvel');
  const p = await at(page, 3, 3); await page.mouse.click(p.x, p.y);
  await expect(page.getByLabel('Propriedades do móvel')).toBeVisible();
  await page.keyboard.press('r'); await expect(page.getByLabel('Giro')).toHaveValue('90');
  await page.getByRole('button', { name: '+ Pavimento' }).click();
  await expect(page.getByRole('button', { name: 'Pavimento 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(stat(page)).toContainText('0 paredes neste pavimento');
  await page.getByRole('button', { name: 'Térreo' }).click();
  await expect(stat(page)).toContainText('4 paredes neste pavimento');
  await page.reload(); await page.getByRole('button', { name: /sem conta/ }).click();
  await expect(stat(page)).toContainText('1 cômodo(s)');
  await expect(page.getByRole('button', { name: 'Pavimento 2' })).toBeVisible();
});

test('local: exportar a planta gera PNG', async ({ page }) => {
  await openLocal(page);
  await tool(page, 'Gerar cômodo');
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar planta (PNG)' }).click()]);
  expect(d.suggestedFilename()).toBe('planta.png');
  expect(readFileSync((await d.path())!).subarray(0, 4).toString('hex')).toBe('89504e47');
});

test('nuvem: cadastro, salvar, recarregar mantém sessão e dados; sessão renova sozinha', async ({ page }) => {
  await signup(page, `u${Date.now()}@ex.com`);
  await newProject(page, 'Casa E2E');
  await tool(page, 'Gerar cômodo');
  await expect(page.getByTestId('status')).toHaveText('Salvo');
  const cookies = await page.context().cookies();
  expect(cookies.filter((c) => c.name.startsWith('av_')).every((c) => c.httpOnly)).toBe(true);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toMatch(/eyJ|token/i); // nada de token no JS
  await page.waitForTimeout(4000); // access token de 3 s expira; o refresh deve renovar sem pedir login
  await page.reload();
  await expect(page.getByText('Olá, Ana')).toBeVisible();
  await page.getByRole('button', { name: 'Casa E2E' }).click();
  await expect(stat(page)).toContainText('1 cômodo(s)');
});

test('nuvem: edição em duas abas gera conflito, e recarregar resolve', async ({ browser }: { browser: Browser }) => {
  const ctxA = await browser.newContext({ acceptDownloads: true }), a = await ctxA.newPage();
  const email = `c${Date.now()}@ex.com`;
  await signup(a, email); await newProject(a, 'Disputado');
  await tool(a, 'Gerar cômodo'); await expect(a.getByTestId('status')).toHaveText('Salvo');

  const ctxB = await browser.newContext(), b = await ctxB.newPage();
  await b.goto('/');
  await b.getByLabel('E-mail').fill(email); await b.getByLabel('Senha').fill('senha-segura-1');
  await b.getByRole('button', { name: 'Entrar' }).click();
  await b.getByRole('button', { name: 'Disputado' }).click();
  await expect(stat(b)).toContainText('1 cômodo(s)');

  await tool(a, 'Gerar cômodo'); await expect(a.getByTestId('status')).toHaveText('Salvo'); // A salva primeiro (2 cômodos)
  await tool(b, 'Limpar pavimento'); // B edita sobre revisão velha
  await expect(b.getByRole('alert')).toContainText('alterado em outra aba');
  await b.getByRole('button', { name: /Recarregar do servidor/ }).click();
  await expect(stat(b)).toContainText('2 cômodo(s)'); // viu o trabalho de A; nada foi sobrescrito
  await ctxA.close(); await ctxB.close();
});
