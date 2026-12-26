# Classificazione feature e roadmap

**Aggiornamento:** 22 dicembre 2026 · [PRD](PRD_Admin_Dashboard_PoliNetwork.md) · [MVP](MVP.md).

ID storici conservati. P0: stabilizzazione interna; P1: completamento; P2: backlog.
Main indica codice integrato, non deploy verificato. Baseline e fonti nel PRD §21.

## Stato per funzionalità

| ID  | Funzionalità                              | Stato al 22 dicembre                                | Priorità e prossimo passo                         |
| --- | ----------------------------------------- | --------------------------------------------------- | ------------------------------------------------- |
| 0   | IdP / OIDC BFF                            | Main                                                | P0: collaudo consumer e configurazione            |
| 1   | RBAC / People                             | Main; onboarding al pilota concluso (admin#189)     | P0: invio massivo degli inviti e controlli        |
| 2   | Consensi                                  | Da progettare                                       | P1: testi, prova, revoca e retention              |
| 2a  | Audit comune                              | Main; `audit:read` presente in Auth                 | P1: copertura eventi Auth                         |
| 2b  | eSign                                     | Main                                                | P1: firma reale e Graph                           |
| 3   | People / Soci                             | Domini separati in main                             | P0: collaudo e ciclo Soci                         |
| 4   | Overview / ricerca                        | Main                                                | P2: ricerca trasversale e KPI                     |
| 5   | Admin / Capo                              | Main, Capo in sola lettura                          | P0: scoping reale; gestione Capo futura           |
| 6   | Quote e ciclo Soci                        | Quote in main; admin#169 bozza; backend#151 chiusa  | P0: decisione del Direttivo                       |
| 7   | Team                                      | Main                                                | P0: verifica delega; tool di team P2              |
| 8   | Inviti / censimento                       | Inviti e Add people in main; censimento mockup      | P1: design fase 3                                 |
| 9   | Compleanni                                | Backend main                                        | P1: recapito reale                                |
| 10  | FAQ                                       | Main                                                | P1: contenuti e import                            |
| 11  | Operatività / CMS / M365                  | Main; M365 in sola lettura                          | P1: collaudo                                      |
| 12  | Associazioni                              | Portale in main; estensioni in PR, backend mancante | P0: PR backend (PRD §12.1)                        |
| 13  | Eventi / PoliTamTam                       | Eventi in main; PoliTamTam backlog                  | P1: collaudo                                      |
| 14  | Aziende                                   | Scope assente                                       | P2: definire bisogni                              |
| 15  | Casa                                      | Backlog                                             | P2                                                |
| 16  | Newsletter                                | Backlog                                             | P2                                                |
| 17  | MCP admin                                 | Main                                                | P1: collaudo OAuth                                |
| 18  | Regolamenti                               | Main                                                | P0: collab, worker, GitHub e notifiche            |
| 19  | Documenti pubblici                        | Main                                                | P1: popolare e verificare                         |
| 20  | Progetti                                  | admin#251–#254 e backend#269–#273 aperte            | P1: revisione e rilascio                          |
| 21  | Gruppi: suggerimenti, link brevi, segnali | Ricerca ordinata in main; resto in issue            | P2: admin#230, #167                               |
| 22  | Broadcast Telegram                        | Issue aperte                                        | P2: base per le promozioni                        |
| 23  | Firme email                               | admin#204 aperta, con conflitti                     | P2                                                |
| 24  | Sicurezza e privacy                       | Issue aperte (PRD §16.3)                            | P0/P1                                             |
| 25  | Ruolo Maintainer in sola lettura          | admin#41, da rivalutare con l'RBAC attuale          | P2                                                |
| 26  | Iscrizione a socio dalla dashboard        | Da progettare (PRD §6.1)                            | P1: domanda, delibera, quota, iscrizione, recesso |
| 27  | «Da fare» unico in Overview               | Da progettare (PRD §2.4, N1)                        | P0: indispensabile                                |

Le proposte nuove (N1–N6) sono nel [PRD §19](PRD_Admin_Dashboard_PoliNetwork.md#19-proposte-di-nuove-funzionalità).

## PR admin aperte

| PR                                                                                                                                                                          | Stato           | Prossimo passo                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ---------------------------------------------------------- |
| [#261](https://github.com/PoliNetworkOrg/admin/pull/261)                                                                                                                    | Aperta          | Token di invito fuori dai log: revisionare e integrare     |
| [#249](https://github.com/PoliNetworkOrg/admin/pull/249)                                                                                                                    | Aperta          | Con backend#247                                            |
| [#250](https://github.com/PoliNetworkOrg/admin/pull/250), [#255](https://github.com/PoliNetworkOrg/admin/pull/255)–[#258](https://github.com/PoliNetworkOrg/admin/pull/258) | In pila su #249 | Mancano le PR backend                                      |
| [#251](https://github.com/PoliNetworkOrg/admin/pull/251)–[#254](https://github.com/PoliNetworkOrg/admin/pull/254)                                                           | In pila         | Con backend#269–#273                                       |
| [#169](https://github.com/PoliNetworkOrg/admin/pull/169)                                                                                                                    | Bozza           | Decisione sulla decadenza; osservazioni di revisione       |
| [#229](https://github.com/PoliNetworkOrg/admin/pull/229)                                                                                                                    | Conflitti       | Decidere l'ordine rispetto alle pile                       |
| [#204](https://github.com/PoliNetworkOrg/admin/pull/204)                                                                                                                    | Conflitti       | Risolvere e revisionare                                    |
| [#233](https://github.com/PoliNetworkOrg/admin/pull/233)                                                                                                                    | Aperta          | Aggiornamento tRPC, con backend#239, web#334, telegram#176 |
| [#183](https://github.com/PoliNetworkOrg/admin/pull/183), [#75](https://github.com/PoliNetworkOrg/admin/pull/75), [#53](https://github.com/PoliNetworkOrg/admin/pull/53)    | Superate        | Proposta di chiusura                                       |
| [#68](https://github.com/PoliNetworkOrg/admin/pull/68)                                                                                                                      | Bozza           | Questa revisione documentale                               |

## PR aperte negli altri repository

- **backend:** #247 (corsi e sedi), #269–#273 (progetti), #239 (tRPC), #38 (`/warn`), #55 (email, bozza).
- **web:** #325 (errori dal backend), #326 (link brevi, bozza), #241/#323/#339 (glass e sfondo), #251 (tema scuro),
  #331 (tipi backend), #334 (tRPC), #145 (gioco CFU, bozza).
- **telegram:** #172 (cache username), #171 e #174 (moderazione), #155 (recovery Redis), #152 e #135 (log e `/warn`),
  #109 (help e menu), #176 (tRPC), #133 (docs, bozza).
- **auth:** #68 (override dei permessi ereditati), #119 (CI).
