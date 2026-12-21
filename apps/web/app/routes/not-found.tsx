import { data } from "react-router";
import { NotFound } from "../components/not-found";

export const loader = () => data(null, { status: 404 });
export const meta = () => [
  { name: "viewport", content: "width=device-width, initial-scale=1.0" },
  { title: "Página não encontrada · Romantize" },
];

export default function Route() {
  return <NotFound />;
}
