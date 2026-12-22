import { redirect } from "react-router";

/** The page of the sales is a part of the board now. */
export const clientLoader = () => redirect("/admin/pedidos?show=crm");

export default function Page() {
  return null;
}
