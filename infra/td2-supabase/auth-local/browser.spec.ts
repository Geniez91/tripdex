import { expect, test, type Page } from '@playwright/test';

const web = 'http://localhost:3000';
const journalApi = 'http://localhost:3001/me/trips';
interface IAccount { email: string; password: string; title: string; tripId: string }
const fixtures = JSON.parse(process.env.TD2_BROWSER_FIXTURES ?? 'null') as { a: IAccount; b: IAccount };
const allowed = new Set([web,'http://localhost:3001','http://gateway:8000']);

function signal() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

async function login(page: Page, account: IAccount) {
  await page.getByLabel('Email', {exact:true}).fill(account.email);
  await page.getByLabel('Mot de passe', {exact:true}).fill(account.password);
  await page.getByRole('button',{name:'Se connecter', exact:true}).click();
  await expect(page.getByRole('button',{name:'Mon compte et mes raccourcis'})).toBeVisible();
}

async function switchToB(page: Page) {
  await page.getByRole('button',{name:'Mon compte et mes raccourcis'}).click();
  await page.getByRole('button',{name:'Se déconnecter'}).click();
  const loginLink = page.getByRole('link',{name:'Connexion',exact:true});
  await expect(loginLink).toBeVisible();
  await expect(page).toHaveURL(web + '/');
  await openJournal(page);
  await expect(page).toHaveURL(url => url.pathname === '/login' && url.searchParams.get('redirect') === '/journal');
  await login(page,fixtures.b);
}

function openJournal(page: Page) {
  return page.getByRole('link',{name:'Journal',exact:true}).click();
}

test.beforeEach(async ({context}) => {
  await context.route('**/*', route =>
    allowed.has(new URL(route.request().url()).origin) ? route.continue() : route.abort('blockedbyclient'));
});

test('SESSION_SWITCH', async ({page,context}) => {
  // Arrange: A can read its own private trip in this browser context.
  await page.goto(web+'/login?redirect=/journal');
  await login(page,fixtures.a);
  await expect(page.getByText(fixtures.a.title,{exact:true})).toBeVisible();

  // Act: switch accounts in the running Nuxt application.
  const ownJournal = page.waitForRequest(request => request.url() === journalApi && request.method() === 'GET');
  await switchToB(page);
  const authorization = (await ownJournal).headers().authorization;

  // Assert: both the journal and the direct Nest endpoint isolate B from A.
  await expect(page.getByText(fixtures.b.title,{exact:true})).toBeVisible();
  await expect(page.getByText(fixtures.a.title,{exact:true})).toHaveCount(0);
  expect(Boolean(authorization)).toBe(true);
  const denied = await context.request.get(journalApi+'/'+fixtures.a.tripId,
    {headers:{authorization},maxRedirects:0});
  expect(denied.status()).toBe(404);
});

test('LATE_SESSION_RESPONSE', async ({page}) => {
  // Arrange: hold the response from real Nest, after it has authorized A.
  const captured = signal();
  const deliver = signal();
  let first = true;
  let genuine = false;
  await page.route(journalApi, async route => {
    if (!first || route.request().method() !== 'GET') return route.continue();
    first = false;
    try {
      const response = await route.fetch({maxRedirects:0,timeout:10_000});
      const rows: unknown = await response.json();
      genuine = response.status() === 200 && Array.isArray(rows)
        && rows.some(row => row?.id === fixtures.a.tripId);
      captured.release();
      await deliver.promise;
      await route.fulfill({response});
    } finally { captured.release(); }
  });

  // Act: change account without replacing the document, then release A.
  await page.goto(web+'/login?redirect=/journal');
  await login(page,fixtures.a);
  await page.evaluate(() => document.documentElement.setAttribute('data-session-test-document','same'));
  try {
    await captured.promise;
    expect(genuine).toBe(true);
    await switchToB(page);
    await expect(page.getByText(fixtures.b.title,{exact:true})).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-session-test-document','same');

    await page.evaluate(title => {
      const root = document.documentElement;
      const observer = new MutationObserver(() => {
        if (document.body.innerText.includes(title)) root.setAttribute('data-session-test-leak','true');
      });
      observer.observe(document.body,{subtree:true,childList:true,characterData:true});
    },fixtures.a.title);
    const delayed = page.waitForResponse(response => response.url() === journalApi && response.request().method() === 'GET');
    deliver.release();
    const response = await delayed;
    expect(await response.finished()).toBeNull();
    const rows: unknown = await response.json();
    expect(Array.isArray(rows) && rows.some(row => row?.id === fixtures.a.tripId)).toBe(true);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    // Assert: A's late data never replaces B's journal, even transiently.
    await expect(page.locator('html[data-session-test-leak]')).toHaveCount(0);
    await expect(page.getByText(fixtures.b.title,{exact:true})).toBeVisible();
    await expect(page.getByText(fixtures.a.title,{exact:true})).toHaveCount(0);
  } finally { deliver.release(); }
});
