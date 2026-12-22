import { expect, test } from "vitest";
import { bannerPhoto } from "./banner-photo.ts";

const image = (src: string) => ({ src, width: 1, height: 1 });
const [wide, tall, other] = [image("wide"), image("tall"), image("other")];
const none = { wide: null, tall: null };

test("a missing shape uses the other, a place without photos the next one, and then none", () => {
  expect(bannerPhoto({ wide, tall })).toEqual({ wide, tall });
  expect(bannerPhoto({ wide, tall: null }, { wide: other, tall: other })).toEqual({ wide, tall: wide });
  expect(bannerPhoto({ wide: null, tall })).toEqual({ wide: tall, tall });
  expect(bannerPhoto(none, { wide: other, tall })).toEqual({ wide: other, tall });
  expect(bannerPhoto(none, none)).toBeNull();
});
