import sharp from "sharp";
import { expect, test } from "vitest";
import { maxPhotoBytes, preparePhoto } from "./photo.ts";
import { createTestPanel, errorOf } from "../staff/staff.testing.ts";

const { api, join } = await createTestPanel();
const { browser } = await join("ana@example.com");
const plain = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#a8573c" } });

test("a phone photo comes out upright, smaller, and without its location", async () => {
  const phone = await plain(4000, 3000)
    .jpeg()
    .withExif({ IFD0: { Make: "Phone" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "27/1 35/1 0/1" } })
    .withMetadata({ orientation: 6 })
    .toBuffer();
  expect((await sharp(phone).metadata()).exif).toBeDefined();
  const response = await browser.send("POST", "/admin/photos", new Uint8Array(phone));
  expect(response.status).toBe(201);
  const photo = (await response.json()) as { src: string; width: number; height: number };
  expect([photo.width, photo.height]).toEqual([1200, 1600]);

  const served = Buffer.from(await (await api.request(photo.src)).arrayBuffer());
  const metadata = await sharp(served).metadata();
  expect(metadata).toMatchObject({ format: "webp", width: 1200, height: 1600 });
  expect([metadata.exif, metadata.xmp, metadata.iptc, metadata.orientation]).toEqual(Array(4).fill(undefined));
});

test("a small photo keeps its size and its transparency", async () => {
  const png = await sharp({ create: { width: 676, height: 720, channels: 4, background: "#0000" } }).png().toBuffer();
  const photo = await preparePhoto(png);
  if ("problem" in photo) throw new Error(photo.problem);
  expect([photo.width, photo.height]).toEqual([676, 720]);
  expect((await sharp(photo.data).metadata()).hasAlpha).toBe(true);
});

test("refuses what is not a photo, and what is too large", async () => {
  const send = async (file: Uint8Array) => errorOf(await browser.send("POST", "/admin/photos", file));
  expect(await send(new TextEncoder().encode("a text renamed to .jpg"))).toBe("400 not_an_image");
  expect(await send(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))).toBe(
    "400 not_an_image",
  );
  const cut = await plain(800, 800).jpeg().toBuffer();
  expect(await send(cut.subarray(0, 300))).toBe("400 not_an_image");
  expect(await send(await plain(7100, 7100).png().toBuffer())).toBe("413 too_large");
  expect(await send(new Uint8Array(maxPhotoBytes + 1))).toBe("413 too_large");
  expect((await browser.get("/admin/me")).status).toBe(200);
});

test("a banner keeps enough pixels for a computer screen", async () => {
  const wide = await plain(4000, 2250).jpeg().toBuffer();
  const size = async (path: string) => {
    const { width, height } = await (await browser.send("POST", path, new Uint8Array(wide))).json();
    return [width, height];
  };
  expect(await size("/admin/photos?for=banner")).toEqual([2400, 1350]);
  expect(await size("/admin/photos")).toEqual([1600, 900]);
});
