const storageKey = "romantize-natal-contact";
const dialog = document.querySelector("#contato");
const form = dialog ? dialog.querySelector("form") : null;

function remember() {
  try {
    localStorage.setItem(storageKey, "1");
  } catch {
    // Private mode can reject storage. The reading still opens.
  }
}

function field(formData, name) {
  return String(formData.get(name) || "").trim();
}

function digitCount(value, end) {
  return value.slice(0, end).replace(/\D/g, "").length;
}

function caretAfterDigits(value, count) {
  if (count <= 0) return 0;
  let seen = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (/\d/.test(value[index])) {
      seen += 1;
      if (seen === count) return index + 1;
    }
  }
  return value.length;
}

function formatNational(digits) {
  if (!digits) return "";
  if (digits.length <= 2) return `(${digits}`;
  const ddd = digits.slice(0, 2);
  const rest = digits.slice(2);
  // Mobiles start with 9. An 11-digit number uses that grouping even if it does not.
  const mobile = rest[0] === "9" || digits.length > 10;
  const split = mobile ? 5 : 4;
  if (rest.length <= split) return `(${ddd}) ${rest}`;
  return `(${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}`;
}

// Brazilian mobile display. A leading +55, or 12–13 digits starting with 55,
// keeps the country code. Anything else that is not a partial national number
// stays as typed so a foreign number can still be submitted.
function formatWhatsapp(raw) {
  if (/[a-z]/i.test(raw)) return raw;
  const hasPlus = /^\s*\+/.test(raw);
  const digits = raw.replace(/\D/g, "");
  if (!digits) return hasPlus ? "+" : "";

  const country = hasPlus || (digits.startsWith("55") && digits.length > 11);
  if (country && digits.startsWith("55") && digits.length <= 13) {
    const pretty = formatNational(digits.slice(2));
    return pretty ? `+55 ${pretty}` : "+55";
  }
  if (!country && digits.length <= 11) return formatNational(digits);
  return raw;
}

function bindWhatsapp(input) {
  let previous = input.value;

  const paint = () => {
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    let digitsBefore = digitCount(raw, caret);
    let formatted = formatWhatsapp(raw);

    if (
      formatted === previous &&
      raw !== previous &&
      raw.length < previous.length &&
      digitsBefore > 0
    ) {
      const digits = previous.replace(/\D/g, "");
      const next = digits.slice(0, digitsBefore - 1) + digits.slice(digitsBefore);
      const hadPlus = /^\s*\+/.test(previous);
      digitsBefore -= 1;
      formatted = formatWhatsapp(`${hadPlus ? "+" : ""}${next}`);
    }

    if (formatted !== raw) {
      input.value = formatted;
      const pos = caretAfterDigits(formatted, digitsBefore);
      input.setSelectionRange(pos, pos);
    }
    previous = input.value;
  };

  const onEdit = (event) => {
    if (event?.isComposing) return;
    paint();
  };

  input.addEventListener("input", onEdit);
  input.addEventListener("change", onEdit);
}

function returnToTop() {
  const pin = () => window.scrollTo(0, 0);
  pin();
  // The dialog close restores the scroll position from behind the modal
  // after the close event. Pin again once that restoration has run.
  requestAnimationFrame(pin);
  setTimeout(pin, 50);
}

if (dialog && form) {
  let seen = false;
  try {
    seen = localStorage.getItem(storageKey) === "1";
  } catch {
    seen = false;
  }

  if (!seen) {
    dialog.addEventListener("close", () => {
      remember();
      returnToTop();
    });

    form.querySelector(".decline").addEventListener("click", () => {
      if (dialog.open) dialog.close();
    });

    const whatsapp = form.querySelector('input[name="whatsapp"]');
    if (whatsapp) bindWhatsapp(whatsapp);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      if (button.disabled) return;
      button.disabled = true;

      const data = new FormData(form);
      const body = {
        name: field(data, "name"),
        email: field(data, "email"),
        whatsapp: field(data, "whatsapp"),
        candle: dialog.dataset.candle || "",
      };

      if (body.name || body.email || body.whatsapp) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          await fetch("/api/natal-contact", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
        } catch {
          // A failed or slow save must not keep the reading closed.
        } finally {
          clearTimeout(timer);
        }
      }

      if (dialog.open) dialog.close();
    });

    dialog.showModal();
  }
}
