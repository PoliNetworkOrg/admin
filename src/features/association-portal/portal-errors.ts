const messages = new Map([
  [
    "This registration has no applicant to redirect",
    "Questa registrazione non ha una persona richiedente da trasferire.",
  ],
  ["Active representative not found", "Referente attivo non trovato."],
  ["Already registered", "L’associazione è già registrata."],
  ["An invitation is already pending for this address", "C’è già un invito in attesa per questo indirizzo."],
  [
    "Approve a replacement responsible first; use explicit revocation for urgent removal",
    "Approva prima un nuovo responsabile; per una rimozione urgente usa la revoca.",
  ],
  ["Association not found", "Associazione non trovata."],
  ["Choose a different association", "Scegli un’altra associazione."],
  [
    "Complete both descriptions before submitting the public profile",
    "Completa entrambe le descrizioni prima di inviare la scheda.",
  ],
  ["Explain the request before submitting", "Spiega la richiesta prima di inviarla."],
  ["Invitation expired or revoked", "Invito scaduto o revocato."],
  ["Only a responsible can propose representatives", "Solo un responsabile può proporre referenti."],
  [
    "Only an unapproved registration can be redirected to an active association",
    "Solo una registrazione non approvata può essere trasferita a un’associazione attiva.",
  ],
  ["Only the applicant can answer a request for information", "Solo chi ha fatto la richiesta può rispondere."],
  ["Only the applicant can edit this request", "Solo chi ha fatto la richiesta può modificarla."],
  ["PoliNetwork approval is required", "Serve l’approvazione di PoliNetwork."],
  ["Reactivate the association before approving changes", "Riattiva l’associazione prima di approvare modifiche."],
  ["Register the association first", "Registra prima l’associazione."],
  ["Reload the request before continuing", "Ricarica la richiesta prima di continuare."],
  ["Representative not found", "Referente non trovato."],
  ["Request not found", "Richiesta non trovata."],
  ["Review registration first", "Esamina prima la registrazione."],
  ["The applicant already has access", "La persona ha già accesso."],
  [
    "Your account was merged. Sign in again before continuing.",
    "Il tuo account è stato unito a un altro. Accedi di nuovo per continuare.",
  ],
  [
    "The association changed. Reload before continuing.",
    "L’associazione è cambiata. Ricarica la pagina prima di continuare.",
  ],
  ["The invited person must accept before approval", "La persona invitata deve accettare prima dell’approvazione."],
  ["The request is not awaiting review", "La richiesta non è in attesa di revisione."],
  ["There is already a working profile", "C’è già una proposta di scheda in corso."],
  [
    "This association is not available for an access request",
    "Non è possibile richiedere accesso a questa associazione.",
  ],
  ["This request cannot be submitted", "Questa richiesta non può essere inviata."],
  ["This request has no editable profile", "Questa richiesta non ha una scheda modificabile."],
  ["This request is already closed", "Questa richiesta è già chiusa."],
  ["Too many requests today. Contact PoliNetwork.", "Troppe richieste oggi. Contatta PoliNetwork."],
  ["Withdraw the submitted request before editing", "Ritira la richiesta inviata prima di modificarla."],
  ["You already have an open access request", "Hai già una richiesta di accesso aperta."],
  ["You already represent this association", "Rappresenti già questa associazione."],
  ["You cannot edit this association", "Non puoi modificare questa associazione."],
  ["You cannot submit this request", "Non puoi inviare questa richiesta."],
  ["The association is not active", "L’associazione non è attiva."],
  ["The applicant already has an open access request", "La persona ha già una richiesta di accesso aperta."],
  [
    "Too many requests today. Contact PoliNetwork.",
    "Hai raggiunto il limite di richieste per oggi. Contatta PoliNetwork.",
  ],
  [
    "You already have ten registration drafts or requests. Contact PoliNetwork.",
    "Hai raggiunto il limite di bozze o richieste di registrazione aperte. Contatta PoliNetwork.",
  ],
  ["Too many open registration drafts", "Hai raggiunto il limite di bozze di registrazione aperte."],
  ["Register the association first", "Registra prima l’associazione."],
  [
    "An invitation was recently sent to this address",
    "È già stato inviato un invito a questo indirizzo nelle ultime 24 ore.",
  ],
  [
    "Only an authorized participant can answer a request for information",
    "Soltanto una persona coinvolta può rispondere.",
  ],
  ["Only an active responsible can manage this proposal", "Solo un responsabile attivo può gestire questa proposta."],
  [
    "Only a responsible or approver can propose representatives for an active association",
    "Solo un responsabile o il Direttivo può proporre referenti per un’associazione attiva.",
  ],
  ["The proposer is no longer a responsible", "Chi ha fatto la proposta non è più responsabile."],
  [
    "Use an explicit role change for an existing representative",
    "Proponi un cambio di ruolo per la persona che è già referente.",
  ],
  ["The target is no longer a representative", "La persona non è più referente."],
  ["This representative already has a pending request", "C’è già una richiesta aperta per questa persona."],
  ["You already have an open representation request", "Hai già una richiesta di rappresentanza aperta."],
  [
    "This command ID was already used. Reload before continuing.",
    "Operazione già usata. Ricarica la pagina prima di continuare.",
  ],
  [
    "This registration command ID was already used.",
    "La registrazione precedente è già stata elaborata. Controlla le tue richieste.",
  ],
  [
    "Choose a valid PNG or JPEG logo up to 1 MiB and 4 megapixels",
    "Scegli un PNG o un JPEG valido, fino a 1 MiB e 4 megapixel.",
  ],
  ["Too many logo uploads. Try later.", "Troppi caricamenti del logo. Riprova più tardi."],
])

/** For responses shown to an applicant. Unknown backend messages may contain implementation details. */
export function portalSubmissionError(message: string, fallback: string) {
  return messages.get(message) ?? fallback
}
