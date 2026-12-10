import { expect, test, type Page } from '@playwright/test';

/**
 * The ribcage lab's follow camera keeps the rocket in frame (ER 093). At liftoff, just after staging, mid-coast and
 * after burnout the spec steps the sim to an exact point, projects the framed craft's bounds to the canvas and checks
 * they are in front of the camera, wholly on screen and a readable size, then reads the pixels inside that box to
 * check the frame is not blank. A second case turns the follow off and checks the same guard fails.
 */

type Box = {
  rect: { left: number; top: number; right: number; bottom: number };
  inFront: boolean;
  inside: boolean;
  heightShare: number;
  sizeShare: number;
  canvas: { left: number; top: number; width: number; height: number };
};
type Read = { step: number; events: { staged: number; flameout: [number, number] }; camera: string };
type Lab = {
  ready(): boolean;
  pause(paused: boolean): Read;
  follow(follow: 'upper' | 'lower'): Read;
  stepTo(step: number): Promise<Read>;
  screenBox(): Promise<Box>;
};
type W = Window & { ribcageLab?: Lab; demoKit?: { set(patch: object): unknown } };

/** Craft must fill at least this share of the canvas's width or height. */
const MIN_SIZE_SHARE = 0.03;
/** Share of the box's pixels that must differ clearly from the sky colour. */
const MIN_INK_SHARE = 0.02;

async function openLab(page: Page): Promise<void> {
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  await page.goto('/ribcage-lab');
  await page.waitForFunction(() => (window as W).ribcageLab?.ready() === true, undefined, { timeout: 60_000 });
  expect(failures, 'page errors while loading').toEqual([]);
  await page.evaluate(() => (window as W).ribcageLab!.pause(true));
}

async function at(page: Page, step: number): Promise<{ read: Read; box: Box }> {
  return page.evaluate(async (s) => {
    const lab = (window as W).ribcageLab!;
    const read = await lab.stepTo(s);
    return { read, box: await lab.screenBox() };
  }, step);
}

/** Share of pixels in the box (padded a little) that differ from the sky by more than a small threshold. */
async function inkShare(page: Page, box: Box): Promise<number> {
  const pad = 4;
  const x = Math.max(0, box.canvas.left + box.rect.left - pad);
  const y = Math.max(0, box.canvas.top + box.rect.top - pad);
  const clip = { x, y, width: Math.max(2, box.rect.right - box.rect.left + 2 * pad), height: Math.max(2, box.rect.bottom - box.rect.top + 2 * pad) };
  const png = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const sky = [0x0d, 0x13, 0x20];
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const d = Math.abs(pixels[i]! - sky[0]!) + Math.abs(pixels[i + 1]! - sky[1]!) + Math.abs(pixels[i + 2]! - sky[2]!);
      if (d > 48) ink++;
    }
    return ink / (pixels.length / 4);
  }, png);
}

async function expectFramed(page: Page, label: string, box: Box): Promise<void> {
  expect(box.inFront, `${label}: craft in front of the camera`).toBe(true);
  expect(box.inside, `${label}: craft box inside the canvas ${JSON.stringify(box.rect)}`).toBe(true);
  expect(box.sizeShare, `${label}: craft size share of the canvas`).toBeGreaterThan(MIN_SIZE_SHARE);
  expect(await inkShare(page, box), `${label}: drawn pixels inside the craft box`).toBeGreaterThan(MIN_INK_SHARE);
}

test('the follow camera keeps the rocket framed from liftoff to burnout', async ({ page }) => {
  await openLab(page);

  const liftoff = await at(page, 120);
  expect(liftoff.read.camera).toBe('side');
  expect(liftoff.read.events.staged).toBe(-1);
  await expectFramed(page, 'liftoff', liftoff.box);

  const staged = await at(page, 560);
  expect(staged.read.events.staged, 'staged before step 560').toBeGreaterThan(0);
  await expectFramed(page, 'after staging', staged.box);

  const coast = await at(page, 1500);
  await expectFramed(page, 'upper stage burning', coast.box);

  const burnout = await at(page, 2800);
  expect(burnout.read.events.flameout[1], 'upper engine flamed out').toBeGreaterThan(0);
  await expectFramed(page, 'after burnout', burnout.box);

  await page.evaluate(() => (window as W).ribcageLab!.follow('lower'));
  const spent = await page.evaluate(() => (window as W).ribcageLab!.screenBox());
  await expectFramed(page, 'spent stage on the ground', spent);
});

test('the framing guard fails when the camera stops following', async ({ page }) => {
  await openLab(page);
  await at(page, 560);
  await page.evaluate(() => (window as W).demoKit!.set({ camera: 'free' }));
  const { box } = await at(page, 1500);
  expect(box.inFront && box.inside, `free camera left behind: ${JSON.stringify(box.rect)}`).toBe(false);
});
