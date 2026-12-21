import { expect, test } from './fixtures';

test.describe('working down the list with the pointer', () => {
  test('archive, then click again without moving the mouse: the next row archives', async ({ mail, page }) => {
    await mail.open('inbox');
    const first = mail.rows.nth(0);
    await expect(first).toBeVisible();
    const subjects = await mail.rows.locator('.row__subject-text').allInnerTexts();

    await first.hover();
    const box = (await first.getByRole('button', { name: 'Archive', exact: true }).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

    for (let i = 0; i < 3; i++) {
      await page.mouse.down();
      await page.mouse.up();
      await expect(mail.row(subjects[i])).toHaveCount(0);
      // The row that slid in under the still pointer is the hovered one, whatever the browser thinks.
      await expect(mail.rows.nth(0).locator('[data-row-index]')).toHaveAttribute('data-hover', '');
      await expect(mail.rows.nth(0).getByRole('button', { name: 'Archive', exact: true })).toBeVisible();
    }
    await expect(mail.rows.nth(0)).toContainText(subjects[3]);
    await expect(mail.snackbar).toContainText('Conversation archived');
  });

  test('a quick double click archives one row and never brings it back', async ({ mail }) => {
    await mail.open('inbox');
    const first = mail.rows.nth(0);
    await expect(first).toBeVisible();
    const [a, b] = await mail.rows.locator('.row__subject-text').allInnerTexts();

    await first.hover();
    await first.getByRole('button', { name: 'Archive', exact: true }).dblclick();

    await expect(mail.row(a)).toHaveCount(0);
    await expect(mail.rows.nth(0)).toContainText(b);
    await expect(mail.snackbar).not.toContainText('moved to Inbox');
  });

  test('Shift previews the range from the last checked row, and Shift-click applies its state', async ({ mail, page }) => {
    await mail.open('inbox');
    await expect(mail.rows.nth(4)).toBeVisible();
    const lead = (i: number) => mail.rows.nth(i).locator('.row__lead');
    const body = (i: number) => mail.rows.nth(i).locator('[data-row-index]');

    await lead(1).click();
    await body(4).hover();
    await expect(mail.list.locator('[data-range]')).toHaveCount(0);

    await page.keyboard.down('Shift');
    await page.mouse.move(0, 0, { steps: 1 });
    await body(4).hover();
    await expect(mail.list.locator('[data-range="add"]')).toHaveCount(3);
    await page.keyboard.up('Shift');
    await expect(mail.list.locator('[data-range]')).toHaveCount(0);

    await lead(4).click({ modifiers: ['Shift'] });
    await expect(page.getByRole('toolbar', { name: '4 selected' })).toBeVisible();
    // Shift-click is a selection, not a text selection.
    expect(await page.evaluate(() => getSelection()?.toString() ?? '')).toBe('');

    // Uncheck row 2: it becomes the anchor, and the range takes its unchecked state.
    await lead(2).click();
    await lead(4).click({ modifiers: ['Shift'] });
    await expect(page.getByRole('toolbar', { name: '1 selected' })).toBeVisible();
    await expect(body(1)).toHaveClass(/row--selected/);
  });
});

test.describe('archiving a whole date section', () => {
  test('its header folds away with the rows, and nothing below jumps when they leave', async ({ mail, page }) => {
    await mail.open('inbox');
    const today = page.locator('.list-group').first();
    await expect(today.locator('.list-section')).toHaveText('Today');
    const next = (await page.locator('.list-group').nth(1).locator('.list-section').innerText()).trim();
    const leads = today.locator('.row__lead');
    await leads.first().click();
    await leads.last().click({ modifiers: ['Shift'] });
    await page.locator('.list-scroll').evaluate((el) => el.scrollTo({ top: 0 }));
    await page.mouse.move(1, 1);

    // When e is pressed, when the header starts to fold and when the Today section leaves the page,
    // and the next header's position on every frame until a while after.
    type Frame = { at: number; top: number; today: boolean };
    type Rec = { frames: Frame[]; pressed: number; folding: number; gone: number };
    await page.evaluate((title) => {
      const w = window as unknown as Rec;
      w.frames = [];
      w.pressed = 0;
      w.folding = 0;
      w.gone = 0;
      window.addEventListener('keydown', () => (w.pressed = performance.now()), { capture: true, once: true });
      const hasToday = () => [...document.querySelectorAll('.list-section')].some((x) => x.textContent?.trim() === 'Today');
      const observer = new MutationObserver(() => {
        if (!w.folding && document.querySelector('.list-section[data-leaving]')) w.folding = performance.now();
        if (!w.gone && !hasToday()) {
          w.gone = performance.now();
          observer.disconnect();
        }
      });
      observer.observe(document.querySelector('.list-scroll')!, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-leaving'] });
      const start = performance.now();
      const tick = () => {
        const h = [...document.querySelectorAll('.list-section')].find((x) => x.textContent?.trim() === title);
        const now = performance.now();
        if (h) w.frames.push({ at: now, top: h.getBoundingClientRect().top, today: hasToday() });
        if (now - start < 5000 && (!w.gone || now - w.gone < 300)) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, next);
    await page.keyboard.press('e');
    await expect(page.locator('.list-section', { hasText: 'Today' })).toHaveCount(0);
    await page.waitForFunction(() => {
      const w = window as unknown as Rec;
      return w.gone > 0 && w.frames.length > 0 && w.frames.at(-1)!.at - w.gone >= 300;
    });

    const { frames, pressed, folding, gone } = await page.evaluate(() => {
      const w = window as unknown as Rec;
      return { frames: w.frames, pressed: w.pressed, folding: w.folding, gone: w.gone };
    });
    // The header folded with the rows, and the section stayed for the whole fold (435ms,
    // --md-sys-motion-spatial-default): removing it sooner makes everything below jump.
    expect(folding).toBeGreaterThan(pressed);
    expect(gone - pressed).toBeGreaterThanOrEqual(435);
    // The header moved up with the collapse...
    const tops = frames.map((f) => f.top);
    expect(tops.slice(1).some((t, i) => Math.abs(t - tops[i]) > 1)).toBe(true);
    // ...and on screen nothing moved as the folded section left. A busy browser can skip painting
    // through the whole fold, so this only compares frames painted back to back.
    const leftAt = frames.findIndex((f) => !f.today);
    expect(leftAt).toBeGreaterThan(0);
    const [before, after] = [frames[leftAt - 1], frames[leftAt]];
    if (after.at - before.at < 100) expect(Math.abs(after.top - before.top), 'a jump as the section left').toBeLessThan(1);
    // It comes to rest where it ends.
    for (const f of frames.slice(leftAt)) expect(Math.abs(f.top - after.top)).toBeLessThan(1);
    await expect(page.getByRole('toolbar', { name: /selected$/ })).toHaveCount(0);
  });
});

test.describe('an empty inbox with replies set aside', () => {
  test('says how many replies are waiting instead of "all caught up", until one comes off the stack', async ({ mail, page }) => {
    await mail.open('inbox');
    await expect(mail.rows.first()).toBeVisible();
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press('j');
      await page.keyboard.press('Shift+L');
      await expect(mail.snackbar).toContainText('Moved to Reply later');
    }
    const empty = page.getByRole('heading', { name: '2 replies to write' });
    for (let i = 0; i < 10 && !(await empty.isVisible()); i++) {
      await page.keyboard.press('*');
      await page.keyboard.press('a');
      await page.keyboard.press('e');
      await page.waitForTimeout(700);
    }
    await expect(empty).toBeVisible();
    await expect(page.getByText("You're all caught up")).toHaveCount(0);
    // Archived rows leave the selection with them.
    await expect(page.getByRole('toolbar', { name: /selected$/ })).toHaveCount(0);

    await page.getByRole('button', { name: "See who's waiting" }).click();
    const stack = page.getByRole('region', { name: 'Reply later' });
    await expect(stack.getByRole('button', { expanded: true })).toBeVisible();
    await expect(page.getByRole('button', { name: "See who's waiting" })).toHaveCount(0);

    // Taken off the stack, a conversation is back in the inbox, so the inbox isn't empty any more.
    await stack.getByRole('button', { name: 'Done, remove from Reply later' }).first().click();
    await expect(mail.list.locator('[data-row-index]')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: /to write$/ })).toHaveCount(0);
  });
});

test('the row menu finds mail from the other person, not from you, when you wrote last', async ({ mail, page }) => {
  await mail.open('inbox');
  const row = mail.row('climbing saturday?');
  await expect(row).toBeVisible();
  await row.click({ button: 'right' });
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: /^Find emails from/ })).toHaveText(/Find emails from Theo/);
});
