import { useLocation, useNavigate, useRouteError } from "react-router";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { errorMessage } from "./words";

/** A purchase that does not open leaves the board as it was. */
export function DialogError() {
  const error = useRouteError();
  const navigate = useNavigate();
  const { search } = useLocation();
  const close = () => void navigate({ pathname: "/admin/pedidos", search }, { replace: true });
  return (
    <Dialog open onOpenChange={close}>
      <DialogContent showCloseButton={false}>
        <DialogTitle>Este pedido não abriu</DialogTitle>
        <DialogDescription>{errorMessage(error)}</DialogDescription>
        <Button onClick={close}>Voltar para os pedidos</Button>
      </DialogContent>
    </Dialog>
  );
}
