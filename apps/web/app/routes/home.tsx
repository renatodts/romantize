import { homeLinks, homeMeta } from "../features/home/home-head";
import { HomePage } from "../features/home/home-page";

export const handle = { bodyId: "topo" };
export const meta = homeMeta;
export const links = homeLinks;

export default function Route() {
  return <HomePage />;
}
