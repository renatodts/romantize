function digitsOf(value: string) {
  return value.replace(/\D/g, "");
}

function caretAfterDigits(value: string, count: number) {
  if (count <= 0) return 0;
  let seen = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (/\d/.test(value.charAt(index))) {
      seen += 1;
      if (seen === count) return index + 1;
    }
  }
  return value.length;
}

function formatNational(digits: string) {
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

/**
 * Brazilian mobile display. A leading +55, or 12 to 13 digits starting with 55, keeps the country
 * code. Anything else that is not a partial national number stays as typed, so a foreign number can
 * still be submitted.
 */
export function formatWhatsapp(raw: string) {
  if (/[a-z]/i.test(raw)) return raw;
  const hasPlus = /^\s*\+/.test(raw);
  const digits = digitsOf(raw);
  if (!digits) return hasPlus ? "+" : "";

  const country = hasPlus || (digits.startsWith("55") && digits.length > 11);
  if (country && digits.startsWith("55") && digits.length <= 13) {
    const pretty = formatNational(digits.slice(2));
    return pretty ? `+55 ${pretty}` : "+55";
  }
  if (!country && digits.length <= 11) return formatNational(digits);
  return raw;
}

/** Formats the field after an edit and says where the caret goes. */
export function editWhatsapp(previous: string, raw: string, caret: number) {
  let digitsBefore = digitsOf(raw.slice(0, caret)).length;
  let value = formatWhatsapp(raw);

  // Deleting only a separator would bring it straight back: delete the digit before it instead.
  const deletedSeparator = value === previous && raw.length < previous.length && digitsBefore > 0;
  if (deletedSeparator) {
    const digits = digitsOf(previous);
    const next = digits.slice(0, digitsBefore - 1) + digits.slice(digitsBefore);
    digitsBefore -= 1;
    value = formatWhatsapp(`${/^\s*\+/.test(previous) ? "+" : ""}${next}`);
  }

  return { value, caret: caretAfterDigits(value, digitsBefore) };
}
