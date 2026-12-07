const MAILBOX_DOMAIN = "personal.apolo.invalid";
const ABBREV = 3;

function letters(value: string | null | undefined, max: number) {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, max);
}

export function buildStaffLoginCode(input: {
  nombres?: string | null;
  apellidoPaterno?: string | null;
  apellidoMaterno?: string | null;
  name?: string | null;
  documentId?: string | null;
}) {
  const dni = (input.documentId || "").replace(/\D/g, "");
  const givenWords = (input.nombres || "").trim().split(/\s+/).filter(Boolean);
  const fullNameWords = (input.name || "").trim().split(/\s+/).filter(Boolean);
  const first = letters(givenWords[0] || fullNameWords[0], 16);
  let second = givenWords[1] ? letters(givenWords[1], ABBREV) : "";
  let paternal = "";
  let maternal = "";

  if (input.apellidoPaterno || input.apellidoMaterno) {
    paternal = letters(input.apellidoPaterno, ABBREV);
    maternal = letters(input.apellidoMaterno, ABBREV);
  } else if (!input.nombres) {
    const rest = fullNameWords.slice(1);
    if (rest.length >= 3) {
      second = letters(rest[0], ABBREV);
      paternal = letters(rest[1], ABBREV);
      maternal = letters(rest[2], ABBREV);
    } else if (rest.length === 2) {
      paternal = letters(rest[0], ABBREV);
      maternal = letters(rest[1], ABBREV);
    } else if (rest.length === 1) {
      paternal = letters(rest[0], ABBREV);
    }
  }

  return `${first}${second}${paternal}${maternal}${dni.slice(-3)}`;
}

export function staffMailbox(code: string) {
  return `${code.trim().toLowerCase()}@${MAILBOX_DOMAIN}`;
}

export function identifierToEmail(raw: string) {
  const value = raw.trim();
  if (!value) return "";
  if (value.includes("@")) return value.toLowerCase();
  return staffMailbox(value);
}
