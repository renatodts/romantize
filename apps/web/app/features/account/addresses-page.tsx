import { type Account, type AddressField, addressLimit, type SavedAddress } from "@romantize/core";
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../components/api";
import { AddressFields } from "../store/address-fields";
import { emptyAddress, tidy } from "../store/checkout";
import { useCep } from "../store/use-cep";
import { AccountForm } from "./account-form";
import { AccountPage } from "./account-page";
import { useForm } from "./use-account";
import { problemText } from "./words";

interface AddressesProps {
  account: Account;
  onAccount: (account: Account) => void;
}

export function AddressesPage() {
  return (
    <AccountPage title="Seus endereços">
      {(account, onAccount) => <Addresses account={account} onAccount={onAccount} />}
    </AccountPage>
  );
}

const pathOf = ({ id }: SavedAddress) => `/account/addresses/${id}`;

function Addresses({ account, onAccount }: AddressesProps) {
  const { addresses } = account;
  /** The address whose form is open, or `new`. */
  const [open, setOpen] = useState<SavedAddress | "new" | null>(null);
  const [asking, setAsking] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; failed?: boolean }>();
  // What was pressed leaves the page, so the focus goes to what it did.
  const noteElement = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (note) noteElement.current?.focus();
  }, [note]);

  function done(changed: Account, text: string) {
    onAccount(changed);
    setOpen(null);
    setAsking(undefined);
    setNote({ text });
  }
  async function change(work: () => Promise<Account>, text: string) {
    setBusy(true);
    try {
      done(await work(), text);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "";
      if (code === "signed_out") window.location.replace("/conta/entrar");
      setNote({ text: problemText(code), failed: true });
    }
    setBusy(false);
  }
  function openForm(address: SavedAddress | "new") {
    setNote(undefined);
    setAsking(undefined);
    setOpen(address);
  }

  if (open) {
    const address = open === "new" ? null : open;
    return (
      <AddressForm
        key={address?.id}
        address={address}
        onCancel={() => setOpen(null)}
        onDone={(changed) => done(changed, "Endereço guardado.")}
      />
    );
  }
  return (
    <section aria-label="Endereços">
      {note && (
        <p ref={noteElement} className={note.failed ? "account-failure" : ""} role={note.failed ? "alert" : "status"} tabIndex={-1}>
          {note.text}
        </p>
      )}
      {addresses.length === 0 && <p>Nenhum endereço guardado. O da próxima compra também pode entrar aqui.</p>}
      <ul className="account-addresses">
        {addresses.map((address) => (
          <li key={address.id}>
            <p>
              {address.main && <strong>Principal</strong>}
              {address.street}, {address.number} {address.complement}
              <br />
              {address.district}, {address.city}, {address.state}
              <br />
              CEP {address.cep}
            </p>
            {asking === address.id ? (
              <div className="account-actions">
                <span>Remover este endereço?</span>
                <button
                  type="button"
                  className="text-link"
                  disabled={busy}
                  onClick={() => change(() => api.delete<Account>(pathOf(address)), "Endereço removido.")}
                >
                  Sim, remover
                </button>
                <button type="button" className="text-link" onClick={() => setAsking(undefined)}>
                  Manter
                </button>
              </div>
            ) : (
              <div className="account-actions">
                <button type="button" className="text-link" onClick={() => openForm(address)}>
                  Mudar
                </button>
                {!address.main && (
                  <button
                    type="button"
                    className="text-link"
                    disabled={busy}
                    onClick={() =>
                      change(() => api.put<Account>(pathOf(address), { ...address, main: true }), "Endereço principal mudado.")
                    }
                  >
                    Usar como principal
                  </button>
                )}
                <button type="button" className="text-link" onClick={() => setAsking(address.id)}>
                  Remover
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {addresses.length < addressLimit ? (
        <button type="button" className="button button-line" onClick={() => openForm("new")}>
          Adicionar endereço
        </button>
      ) : (
        <p>{problemText("too_many_addresses")}</p>
      )}
    </section>
  );
}

interface AddressFormProps {
  /** Null for a new one. */
  address: SavedAddress | null;
  onCancel: () => void;
  onDone: (account: Account) => void;
}

function AddressForm({ address, onCancel, onDone }: AddressFormProps) {
  const form = useForm();
  const [typed, setTyped] = useState(emptyAddress);
  const { cepNote, putAddress, markTyped } = useCep(typed, setTyped, () => {
    for (const name of ["street", "district", "city", "state"]) form.clear(name);
  });
  const { element, ready } = form;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the form opens
  useEffect(() => {
    if (address) putAddress(address);
  }, []);
  useEffect(() => {
    if (ready) element.current?.querySelector("input")?.focus();
  }, [ready, element]);

  async function send() {
    const changed = await form.send(() =>
      address ? api.put<Account>(pathOf(address), typed) : api.post<Account>("/account/addresses", typed),
    );
    if (changed) onDone(changed);
  }
  const field = (name: AddressField) => ({
    name,
    value: typed[name],
    problem: form.problem(name),
    onValue(value: string) {
      markTyped(name);
      form.clear(name);
      setTyped((current) => ({ ...current, [name]: value }));
    },
    onBlur: () => setTyped((current) => ({ ...current, [name]: tidy(name, current[name]) })),
  });
  return (
    <section aria-labelledby="address-form">
      <h2 id="address-form">{address ? "Mudar o endereço" : "Novo endereço"}</h2>
      <AccountForm
        form={form}
        onSend={send}
        action="Guardar o endereço"
        busy="Guardando…"
        after={
          <button type="button" className="text-link" onClick={onCancel}>
            Cancelar
          </button>
        }
      >
        <AddressFields field={field} cepNote={cepNote} />
      </AccountForm>
    </section>
  );
}
