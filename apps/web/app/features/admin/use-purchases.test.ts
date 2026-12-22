import type { BoardList } from "@romantize/core";
import { expect, test, vi } from "vitest";
import { api } from "./api";
import { readAgain } from "./use-purchases";

const page = (ids: number[], more: boolean) => ({ cards: ids.map((id) => ({ id: String(id) })), more }) as unknown as BoardList;

test("every open page of the list is read again, and not only the first", async () => {
  const pages: Record<string, BoardList> = { null: page([5, 4], true), 4: page([3, 2], true), 2: page([1], false) };
  const get = vi.spyOn(api, "get").mockImplementation(async (path: string) => pages[String(new URL(path, "http://x").searchParams.get("after"))] as never);
  const ids = async (open: number) => {
    const answer = await readAgain("list", new URLSearchParams({ show: "all" }), open);
    return answer.view === "list" && [answer.list.cards.map(({ id }) => id).join(""), answer.list.more];
  };
  expect(await ids(4)).toEqual(["5432", true]);
  expect(get).toHaveBeenLastCalledWith("/admin/board/list?show=all&after=4");
  expect(await ids(2)).toEqual(["54", true]);
  expect(await ids(9)).toEqual(["54321", false]);
});
