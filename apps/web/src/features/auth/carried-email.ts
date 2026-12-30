let carriedEmail = "";

export function carryEmail(email: string) {
  carriedEmail = email;
}

export function readCarriedEmail() {
  return carriedEmail;
}

export function clearCarriedEmail() {
  carriedEmail = "";
}
