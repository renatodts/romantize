import { ApiError } from "../../components/api.ts";

export { ApiError, api } from "../../components/api.ts";

/** The page that solves a refused session, or null when the error is something else. */
export function loginPageFor(error: unknown) {
  if (!(error instanceof ApiError)) return null;
  if (error.code === "second_step_setup_required") return "/admin/duas-etapas";
  if (["signed_out", "not_staff", "second_step_required"].includes(error.code)) return "/admin/entrar";
  return null;
}
