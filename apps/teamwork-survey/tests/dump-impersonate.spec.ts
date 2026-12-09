// THROWAWAY dump (delete after use): learns how Impersonation works and what the Officer Teamwork Survey page looks like
// while impersonating. It saves NOTHING: the only state it changes is "impersonating Marcus, David", and the last step
// always stops that again.
//
// Run:  npx playwright test dump-impersonate --project=teamwork-survey --workers=1 --reporter=list 2>&1 | Tee-Object dump-impersonate.md
//
// Every step has its own try/catch, so one failing step does not stop the rest; read the "!! step failed" lines.

import { test, expect, type Page, type Locator } from '@playwright/test';

// Who to impersonate; set IMPERSONATE_NAME="Guha, Rahul" (PowerShell: $env:IMPERSONATE_NAME = "Guha, Rahul") for someone else.
const NAME = process.env.IMPERSONATE_NAME ?? 'Marcus, David';

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s);

async function step(title: string, body: () => Promise<void>) {
  console.log(`\n===== ${title} =====`);
  try {
    await body();
  } catch (error) {
    console.log(`!! step failed: ${cut(String(error), 700)}`);
  }
}

/** "Impersonated as: Marcus, David" shown in the header, or "(not impersonating)". */
async function headerInfo(page: Page, label: string) {
  const body = await page.locator('body').innerText();
  const match = body.match(/Impersonated as:?\s*([^\n]+)/i);
  const navbar = (await page.locator('.navbar-text').allInnerTexts()).map(clean);
  console.log(`[header] ${label}: url=${page.url()} | impersonated as: ${match ? clean(match[1]) : '(not impersonating)'} | navbar-text=${JSON.stringify(navbar)}`);
}

async function tabInfo(page: Page, label: string) {
  const rows: string[] = [];
  for (const link of await page.locator('#navTabs a.nav-link').all()) {
    const active = ((await link.getAttribute('class')) ?? '').includes('active') ? ' (active)' : '';
    rows.push(`${clean(await link.innerText())} -> ${await link.getAttribute('href')}${active}`);
  }
  console.log(`[tabs] ${label}: ${rows.join(' | ') || 'none'}`);
}

/** Names and sizes only (never values), plus whether a value contains the impersonated name. */
async function storageInfo(page: Page, label: string) {
  const has = (v: string) => {
    try {
      return /marcus/i.test(decodeURIComponent(v));
    } catch {
      return /marcus/i.test(v);
    }
  };
  const cookies = await page.context().cookies();
  console.log(
    `[storage] ${label} cookies: ` +
      (cookies
        .map((c) => `${c.name}(len ${c.value.length}${has(c.value) ? ', has name' : ''}${c.httpOnly ? ', httpOnly' : ''}${c.expires === -1 ? ', session' : ''})`)
        .join(' ; ') || 'none'),
  );
  for (const kind of ['localStorage', 'sessionStorage'] as const) {
    const items = await page.evaluate(
      (k) => Object.entries((window as any)[k]).map(([key, v]) => ({ key, len: String(v).length, name: /marcus/i.test(String(v)) })),
      kind,
    );
    console.log(`[storage] ${label} ${kind}: ${items.map((i) => `${i.key}(len ${i.len}${i.name ? ', has name' : ''})`).join(' ; ') || 'none'}`);
  }
}

/** Print the app's API calls made until the returned function is awaited. */
function watchNetwork(page: Page) {
  const lines: Promise<string>[] = [];
  const onResponse = (response: import('@playwright/test').Response) => {
    const request = response.request();
    if (!['xhr', 'fetch'].includes(request.resourceType())) return;
    lines.push(
      (async () => {
        const body =
          request.method() === 'GET'
            ? ''
            : ` body=${cut(request.postData() ?? '', 200)} -> ${cut(await response.text().catch(() => '(unavailable)'), 200)}`;
        return `${request.method()} ${response.url()} -> ${response.status()}${body}`;
      })(),
    );
  };
  page.on('response', onResponse);
  return async () => {
    page.off('response', onResponse);
    for (const line of await Promise.all(lines)) console.log(`[net] ${line}`);
  };
}

const dropdownOptions = (page: Page) => page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option');

/**
 * Close an open dropdown by clicking something harmless. NOT the page corner: on this app (2, 2) lands on the hamburger
 * button and opens the side menu, whose backdrop then blocks the next click.
 */
async function clickAway(page: Page) {
  const harmless = page.locator('.ant-alert, .pageHeader, form.ant-form').first();
  await harmless.click({ position: { x: 4, y: 4 } });
}

/** Every option of an antd Select (virtual list: scroll and collect), then close it by clicking away. */
async function readSelect(page: Page, select: Locator, maxPages = 60): Promise<string[]> {
  await select.click();
  await expect(dropdownOptions(page).first()).toBeVisible();
  const holder = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .rc-virtual-list-holder');
  if (await holder.count()) {
    await holder.evaluate(async (el) => {
      el.scrollTop = 0;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
  }
  const collected: string[] = [];
  for (let i = 0; i < maxPages; i++) {
    for (const text of (await dropdownOptions(page).allInnerTexts()).map(clean)) if (!collected.includes(text)) collected.push(text);
    if (!(await holder.count())) break;
    const moved = await holder.evaluate(async (el) => {
      const before = el.scrollTop;
      el.scrollTop += el.clientHeight - 10;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      return el.scrollTop > before;
    });
    if (!moved) break;
  }
  await clickAway(page);
  await expect(dropdownOptions(page)).toHaveCount(0);
  return collected;
}

/** Open an antd Select and click the option with exactly this text, scrolling the virtual list. False if it is not there. */
async function chooseFromSelect(page: Page, select: Locator, text: string, maxPages = 60): Promise<boolean> {
  await select.click();
  await expect(dropdownOptions(page).first()).toBeVisible();
  const holder = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .rc-virtual-list-holder');
  if (await holder.count()) {
    await holder.evaluate(async (el) => {
      el.scrollTop = 0;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
  }
  for (let i = 0; i < maxPages; i++) {
    const index = (await dropdownOptions(page).allInnerTexts()).map(clean).indexOf(clean(text));
    if (index >= 0) {
      await dropdownOptions(page).nth(index).click();
      await expect(dropdownOptions(page)).toHaveCount(0);
      return true;
    }
    if (!(await holder.count())) break;
    const moved = await holder.evaluate(async (el) => {
      const before = el.scrollTop;
      el.scrollTop += el.clientHeight - 10;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      return el.scrollTop > before;
    });
    if (!moved) break;
  }
  await clickAway(page);
  return false;
}

test('DUMP impersonation + Officer Teamwork Survey page (read-only)', async ({ page, browser }, testInfo) => {
  test.setTimeout(600_000);
  page.setDefaultTimeout(20_000); // a stuck click fails its own step in 20s instead of eating the whole test
  const use = testInfo.project.use as { baseURL?: string; httpCredentials?: { username: string; password: string } };
  const tabs = page.locator('#navTabs a.nav-link');
  const impersonationHeading = page.getByText('Impersonation', { exact: true }).first();
  const submit = page.getByRole('button', { name: 'Submit', exact: true });

  /**
   * Impersonation lives in the page only: the first run showed that a full page load (page.goto / reload) drops it and
   * nothing is kept on the server or in cookies. So: open the app, impersonate by clicking, and reach the Officer tab by
   * clicking its link by name (no page.goto after impersonating).
   */
  async function impersonateAndOpenOfficerTab() {
    // Opened by address, as in the run that worked: through the hamburger menu the suggestions never appeared.
    await page.goto('impersonate');
    await expect(impersonationHeading).toBeVisible();
    await page.locator('.ant-select').first().click();
    await page.keyboard.type(NAME, { delay: 40 });
    await expect(dropdownOptions(page).first()).toBeVisible({ timeout: 20_000 });
    await dropdownOptions(page).filter({ hasText: NAME }).first().click();
    await page.getByRole('button', { name: 'Impersonate', exact: true }).click();
    await page.getByRole('button', { name: 'Back To Application' }).click();
    await expect(tabs.first()).toBeVisible({ timeout: 60_000 });
    await tabs.filter({ hasText: 'Officer Teamwork Survey' }).click();
    await expect(page).toHaveURL(/officerteamworksurvey$/);
    await expect(submit).toBeVisible({ timeout: 90_000 });
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
    await headerInfo(page, 'officer tab, impersonating');
  }

  try {
    await step('0. before impersonating', async () => {
      await page.goto('officeheadreview');
      await expect(tabs.first()).toBeVisible({ timeout: 90_000 });
      await headerInfo(page, 'start');
      await tabInfo(page, 'start');
      await storageInfo(page, 'start');
    });

    await step('1. the Impersonate page through the hamburger menu', async () => {
      await page.locator('button.navbar-toggler').click();
      await page.getByRole('link', { name: 'Impersonate', exact: true }).click();
      await expect(impersonationHeading).toBeVisible();
      console.log(`[menu] url after clicking Impersonate: ${page.url()}`);
    });

    await step('2a. what /impersonatelink shows (the address you remembered; it did not show the form last time)', async () => {
      await page.goto('impersonatelink');
      await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
      console.log(`[link] url=${page.url()} | text: ${cut(clean(await page.locator('body').innerText()), 300)}`);
    });

    await step('2b. the Impersonate page by its own address /impersonate (what the menu opens)', async () => {
      await page.goto('impersonate');
      await expect(impersonationHeading).toBeVisible();
      console.log(`[page] url=${page.url()}`);
      console.log(`[page] text: ${cut(clean(await page.locator('body').innerText()), 600)}`);
      for (const input of await page.locator('input').all()) {
        const attrs = await input.evaluate((el: HTMLInputElement) => ({
          type: el.type, id: el.id, name: el.name, placeholder: el.placeholder, value: el.value, cls: el.className,
          readOnly: el.readOnly, disabled: el.disabled, role: el.getAttribute('role'), visible: !!el.offsetParent,
        }));
        console.log(`[input] ${JSON.stringify(attrs)}`);
      }
      for (const button of await page.getByRole('button').all()) {
        console.log(`[button] "${clean(await button.innerText())}" disabled=${await button.isDisabled()}`);
      }
      const html = await page.locator('.ant-select').first().evaluate((el) => (el.closest('form') ?? el.parentElement?.parentElement?.parentElement)?.outerHTML ?? '');
      console.log(`[html] ${cut(html, 3000)}`);
    });

    await step('3. the name box is a type-ahead (min 3 characters): what do 3 letters and the full name suggest?', async () => {
      await page.goto('impersonate');
      await expect(impersonationHeading).toBeVisible();
      const select = page.locator('.ant-select').first();
      await select.click();
      await page.keyboard.type('Mar', { delay: 60 });
      await expect(dropdownOptions(page).first()).toBeVisible();
      const few = (await dropdownOptions(page).allInnerTexts()).map(clean);
      console.log(`[names] after "Mar": ${few.length} suggestions: ${cut(few.slice(0, 15).join(' | '), 500)}`);
      await page.keyboard.type('cus, David', { delay: 60 });
      await page.waitForTimeout(1500);
      const full = (await dropdownOptions(page).allInnerTexts()).map(clean);
      console.log(`[names] after "${NAME}": ${full.length} suggestions: ${cut(full.join(' | '), 500)}`);
    });

    await step('4. choose the name, click Impersonate, watch the calls and storage', async () => {
      await page.goto('impersonate');
      await expect(impersonationHeading).toBeVisible();
      const select = page.locator('.ant-select').first();
      await select.click();
      await page.keyboard.type(NAME, { delay: 40 });
      await expect(dropdownOptions(page).first()).toBeVisible({ timeout: 20_000 });
      const shown = (await dropdownOptions(page).allInnerTexts()).map(clean);
      const index = shown.indexOf(NAME);
      console.log(`[names] suggestions: ${cut(shown.join(' | '), 400)} | exact match at ${index}`);
      await dropdownOptions(page).nth(Math.max(index, 0)).click();
      console.log(`[names] box now shows "${clean(await select.locator('.ant-select-selection-item').innerText().catch(() => '(nothing)'))}" | Impersonate enabled: ${await page.getByRole('button', { name: 'Impersonate', exact: true }).isEnabled()}`);
      await storageInfo(page, 'before Impersonate click');
      const stopWatching = watchNetwork(page);
      await page.getByRole('button', { name: 'Impersonate', exact: true }).click();
      await page.getByRole('button', { name: 'Stop Impersonate' }).waitFor({ timeout: 20_000 }).catch(() => console.log('"Stop Impersonate" did not appear within 20s'));
      await stopWatching();
      console.log(`[page] text after: ${cut(clean(await page.locator('body').innerText()), 500)}`);
      for (const button of await page.getByRole('button').all()) console.log(`[button] "${clean(await button.innerText())}"`);
      await headerInfo(page, 'after Impersonate click');
      await storageInfo(page, 'after Impersonate click');
    });

    await step('5. Back To Application', async () => {
      const stopWatching = watchNetwork(page);
      await page.getByRole('button', { name: 'Back To Application' }).click();
      await expect(tabs.first()).toBeVisible({ timeout: 60_000 });
      await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
      await stopWatching();
      await headerInfo(page, 'after Back To Application');
      await tabInfo(page, 'while impersonating');
    });

    await step('6. Officer Teamwork Survey: banner and form structure', async () => {
      await impersonateAndOpenOfficerTab();
      await headerInfo(page, 'officer tab');
      const alerts = page.locator('.ant-alert');
      console.log(`[banner] .ant-alert count=${await alerts.count()}`);
      for (const alert of await alerts.all()) {
        console.log(`[banner] class="${await alert.getAttribute('class')}" text="${clean(await alert.innerText())}"`);
        for (const link of await alert.getByRole('link').all()) {
          console.log(`[banner] link "${clean(await link.innerText())}" href=${await link.getAttribute('href')} target=${await link.getAttribute('target')}`);
        }
      }
      const items = page.locator('form.ant-form .ant-form-item');
      for (let i = 0; i < (await items.count()); i++) {
        const item = items.nth(i);
        const label = clean(await item.locator('label').first().innerText().catch(() => '(no label)'));
        const kinds = [
          (await item.locator('.ant-select').count()) ? 'select' : '',
          (await item.locator('.jodit-wysiwyg').count()) ? 'editor' : '',
          (await item.locator('.ant-checkbox-input').count()) ? `checkbox(checked=${await item.locator('.ant-checkbox-input').first().isChecked()})` : '',
          (await item.locator('button').count()) ? 'buttons' : '',
        ].filter(Boolean).join('+');
        const required = (await item.locator('.ant-form-item-required').count()) ? 'REQUIRED' : 'optional';
        const labelFor = await item.locator('label').first().getAttribute('for').catch(() => null);
        console.log(`[field ${i + 1}] "${label}" | ${required} | ${kinds} | label for=${labelFor}`);
      }
      console.log(`[editors] ${await page.locator('.jodit-wysiwyg').count()} editors; counters: ${(await page.locator('.jodit-status-bar').allInnerTexts()).map(clean).join(' | ')}`);
      console.log(`[buttons] ${(await page.locator('form.ant-form').getByRole('button').allInnerTexts()).map(clean).join(' | ')}`);
    });

    await step('7. every dropdown in the form: all options in the order shown', async () => {
      await impersonateAndOpenOfficerTab();
      const items = page.locator('form.ant-form .ant-form-item').filter({ has: page.locator('.ant-select') });
      for (let i = 0; i < (await items.count()); i++) {
        const item = items.nth(i);
        const label = clean(await item.locator('label').first().innerText().catch(() => '(no label)'));
        const select = item.locator('.ant-select').first();
        const disabled = ((await select.getAttribute('class')) ?? '').includes('ant-select-disabled');
        const chosen = clean(await select.locator('.ant-select-selection-item').innerText().catch(() => '(nothing)'));
        const options = await readSelect(page, select);
        const shown = options.length > 25 ? `${options.slice(0, 25).join(' | ')} | … (+${options.length - 25} more)` : options.join(' | ');
        console.log(`[select ${i + 1}] "${label}" disabled=${disabled} shows="${chosen}" | ${options.length} options: ${shown}`);
      }
    });

    await step('8. the tables: headers, sort arrows, filter funnels, rows, row icons', async () => {
      await impersonateAndOpenOfficerTab();
      const tables = page.locator('.ant-table');
      console.log(`[tables] .ant-table count=${await tables.count()}, <table> count=${await page.locator('table').count()}`);
      for (let t = 0; t < (await tables.count()); t++) {
        const table = tables.nth(t);
        console.log(`--- table ${t + 1} ---`);
        for (const th of await table.locator('thead th').all()) {
          const sorter = (await th.locator('.ant-table-column-sorter').count()) ? 'sort' : '-';
          const filter = (await th.locator('.ant-table-filter-trigger').count()) ? 'filter' : '-';
          const search = (await th.locator('.anticon-search').count()) ? 'search-icon' : '-';
          console.log(`[header] "${clean(await th.innerText())}" | ${sorter} | ${filter} | ${search}`);
        }
        const rows = table.locator('tbody tr.ant-table-row');
        console.log(`[rows] ${await rows.count()} rows${(await table.locator('tr.ant-table-placeholder').count()) ? ' (placeholder: ' + clean(await table.locator('tr.ant-table-placeholder').innerText()) + ')' : ''}`);
        for (let r = 0; r < Math.min(3, await rows.count()); r++) {
          const row = rows.nth(r);
          console.log(`[row ${r + 1}] ${cut(clean(await row.innerText()), 260)}`);
          const icons = await row.locator('button').evaluateAll((buttons) => buttons.map((b) => (b.querySelector('svg')?.getAttribute('data-icon') ?? b.textContent ?? '').trim() + '|' + (b.className || '').slice(0, 40)));
          console.log(`[row ${r + 1}] buttons (icon|class): ${icons.join('  ;  ')}`);
        }
      }
      console.log(`[paging] ${(await page.locator('.ant-pagination .ant-select-selection-item').allInnerTexts()).map(clean).join(' | ')}`);
    });

    await step('9. column filters: what each funnel offers', async () => {
      await impersonateAndOpenOfficerTab();
      const tables = page.locator('.ant-table');
      for (let t = 0; t < (await tables.count()); t++) {
        const triggers = tables.nth(t).locator('thead th .ant-table-filter-trigger');
        for (let f = 0; f < (await triggers.count()); f++) {
          const header = clean(await triggers.nth(f).locator('xpath=ancestor::th[1]').innerText());
          await triggers.nth(f).click();
          const popup = page.locator('.ant-table-filter-dropdown:visible');
          await expect(popup).toBeVisible();
          const options = (await popup.locator('.ant-dropdown-menu-item').allInnerTexts()).map(clean);
          const search = await popup.locator('input').first().getAttribute('placeholder').catch(() => null);
          const buttons = (await popup.getByRole('button').allInnerTexts()).map(clean);
          console.log(`[filter] table ${t + 1} "${header}": search placeholder=${search} | buttons=${buttons.join('/')} | ${options.length} options: ${cut(options.slice(0, 8).join(' | '), 300)}`);
          await clickAway(page);
          await expect(popup).toBeHidden();
        }
      }
    });

    await step('10. empty Submit (client-side validation only) and the green "+" on the right-hand list', async () => {
      await impersonateAndOpenOfficerTab();
      await submit.click();
      await page.waitForTimeout(800);
      console.log(`[validation] ${(await page.locator('form.ant-form .ant-form-item-explain-error').allInnerTexts()).map(clean).join(' | ') || '(no messages)'}`);

      await impersonateAndOpenOfficerTab(); // fresh form again
      const list = page.locator('.ant-table').filter({ hasText: 'Matters' }).first();
      const first = list.locator('tbody tr.ant-table-row').first();
      const who = clean(await first.locator('td').first().innerText());
      console.log(`[plus] first officer on the list: "${who}"`);
      await first.locator('button').first().click();
      await page.waitForTimeout(800);
      const officer = page.locator('form.ant-form .ant-form-item').filter({ has: page.locator('label', { hasText: 'Officer Name' }) }).locator('.ant-select').first();
      console.log(`[plus] Officer Name now shows "${clean(await officer.locator('.ant-select-selection-item').innerText().catch(() => '(nothing)'))}", disabled=${((await officer.getAttribute('class')) ?? '').includes('ant-select-disabled')}`);
      console.log(`[plus] form buttons now: ${(await page.locator('form.ant-form').getByRole('button').allInnerTexts()).map(clean).join(' | ')}`);
    });

    await step('11. does the impersonation survive a reload, a copy of the saved state, a brand-new session?', async () => {
      await impersonateAndOpenOfficerTab();
      await page.reload();
      await expect(submit).toBeVisible({ timeout: 90_000 });
      await headerInfo(page, 'after reload');

      const state = await page.context().storageState();
      const credentials = use.httpCredentials ? { httpCredentials: use.httpCredentials } : {};
      for (const [label, extra] of [['new context WITH the saved storage state', { storageState: state }], ['new context with NOTHING saved', {}]] as const) {
        const context = await browser.newContext({ baseURL: use.baseURL, serviceWorkers: 'block', ...credentials, ...extra });
        try {
          const other = await context.newPage();
          await other.goto('officeheadreview');
          await expect(other.locator('#navTabs a.nav-link').first()).toBeVisible({ timeout: 90_000 });
          await headerInfo(other, label);
          await tabInfo(other, label);
        } finally {
          await context.close();
        }
      }
    });
    await step('12. a survey Marcus already has: eye / pencil / trash icons, "already exists" prompt (nothing is saved or deleted)', async () => {
      await impersonateAndOpenOfficerTab();
      const form = page.locator('form.ant-form');
      const mine = page.locator('.ant-table').nth(1); // My Submissions
      const first = mine.locator('tbody tr.ant-table-row').first();
      if (!(await first.count())) {
        console.log('(no submissions to look at: add one by hand for this person and run again)');
        return;
      }
      const officer = clean(await first.locator('td').first().innerText());
      console.log(`[row] ${cut(clean(await first.innerText()), 400)}`);
      const buttons = first.locator('button');
      for (let i = 0; i < (await buttons.count()); i++) {
        const icon = await buttons.nth(i).locator('svg').first().getAttribute('data-icon').catch(() => null);
        console.log(`[row button ${i + 1}] data-icon=${icon}`);
      }
      const formState = async (label: string) => {
        const selects = await form.locator('.ant-select').evaluateAll((els) =>
          els.map((e) => ({ shows: (e.querySelector('.ant-select-selection-item')?.textContent ?? '').trim(), disabled: e.classList.contains('ant-select-disabled') })),
        );
        const editors = (await form.locator('.jodit-wysiwyg').allInnerTexts()).map((t) => cut(clean(t), 60));
        const anonymous = await form.locator('.ant-checkbox-input').first().isChecked();
        const names = (await form.getByRole('button').allInnerTexts()).map(clean).filter(Boolean);
        console.log(`[form ${label}] selects=${JSON.stringify(selects)} | editors=${JSON.stringify(editors)} | anonymous checked=${anonymous} | buttons=${names.join(' | ')} | modal=${cut(clean((await page.locator('.ant-modal:visible').allInnerTexts()).join(' ')), 200) || '(none)'}`);
      };

      const eye = first.locator('button:has(svg[data-icon*="eye"])');
      if (await eye.count()) {
        await eye.click();
        await page.waitForTimeout(1000);
        await formState('after the eye icon');
        await impersonateAndOpenOfficerTab();
      }
      const pencil = mine.locator('tbody tr.ant-table-row').first().locator('button:has(svg[data-icon*="pen"], svg[data-icon*="edit"])');
      if (await pencil.count()) {
        await pencil.click();
        await page.waitForTimeout(1000);
        await formState('after the pencil icon');
        await impersonateAndOpenOfficerTab();
      }
      const trash = mine.locator('tbody tr.ant-table-row').first().locator('button:has(svg[data-icon*="trash"])');
      if (await trash.count()) {
        await trash.click();
        const popover = page.locator('.ant-popover:not(.ant-popover-hidden)');
        await expect(popover).toBeVisible();
        console.log(`[delete] popover: "${clean(await popover.innerText())}" | buttons=${(await popover.getByRole('button').allInnerTexts()).map(clean).join(' | ')}`);
        await popover.getByRole('button', { name: 'Cancel', exact: true }).click();
        await impersonateAndOpenOfficerTab();
      }

      // Pick the already-reviewed officer in the form: is there an "already exists" prompt?
      const officerSelect = form.locator('.ant-form-item').filter({ has: page.locator('label[for="OfficerEmpNo"]') }).locator('.ant-select').first();
      await officerSelect.click();
      await page.keyboard.type(officer.slice(0, 5), { delay: 40 });
      await dropdownOptions(page).filter({ hasText: officer }).first().click();
      await page.waitForTimeout(1500);
      await formState('after picking a reviewed officer in the dropdown');
      console.log(`[prompt] text with "already": ${(await page.getByText(/already/i).allInnerTexts()).map(clean).join(' | ') || '(none)'} | Yes visible=${await page.getByRole('button', { name: 'Yes', exact: true }).isVisible()} | No visible=${await page.getByRole('button', { name: 'No', exact: true }).isVisible()}`);
    });
  } finally {
    await step('99. STOP impersonating (always runs)', async () => {
      await page.goto('impersonate');
      await expect(impersonationHeading).toBeVisible();
      const stop = page.getByRole('button', { name: 'Stop Impersonate' });
      if (await stop.isVisible()) {
        const stopWatching = watchNetwork(page);
        await stop.click();
        await page.getByRole('button', { name: 'Impersonate', exact: true }).waitFor({ timeout: 20_000 }).catch(() => console.log('page did not return to the name form within 20s'));
        await stopWatching();
      } else {
        console.log('(was not impersonating)');
      }
      console.log(`[page] text: ${cut(clean(await page.locator('body').innerText()), 400)}`);
      await headerInfo(page, 'after stopping');
      await storageInfo(page, 'after stopping');
    });
  }
});
