import type { ModerationApi } from "./moderation.api.server"
import {
  ITEM_ACTIONS,
  type ItemAction,
  type ItemKind,
  type ItemOutcome,
  type ItemReview,
  type ItemTranslation,
  type LogRecord,
  type LogType,
  type ModerationItem,
} from "./moderation.types"

/**
 * Agent mode's stand-in for the backend's `tg.moderation.*` and `tg.auditLog.list`. State lives for the dev server's
 * lifetime. Permissions and the way a card ends follow the backend and the bot. Nobody here exists. A few cards show an
 * answer other than "done": the bot refuses to delete Dario's old message, Elena's report was just handled by someone
 * else, and the bot doesn't answer in time about Yu.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const PAGE = 50

type Stored = Omit<ModerationItem, "actions"> & { answer?: "refused" | "ended" | "timeout" }

/** The permissions behind each button, one of which is enough. */
const PERMISSION: Record<ItemKind, Partial<Record<ItemAction, string[]>>> = {
  report: {
    ignore: ["tg:messages:delete", "tg:moderate", "tg:moderate:global"],
    delete: ["tg:messages:delete"],
    kick: ["tg:moderate"],
    ban: ["tg:moderate"],
    ban_all: ["tg:moderate:global"],
  },
  campaign_review: { confirm: ["tg:moderate:global"], release: ["tg:moderate:global"] },
  granted_message: { delete: ["tg:grants:manage"], interrupt: ["tg:grants:manage"] },
}

const OUTCOME: Partial<Record<ItemAction, ItemOutcome>> = {
  ignore: "ignored",
  delete: "deleted",
  kick: "kicked",
  ban: "banned",
  ban_all: "ban_all",
  confirm: "confirmed",
  release: "released",
}

const GROUPS = {
  analisi: { id: -1001111111111, title: "Analisi Matematica 1 (Ing. Informatica)" },
  affitti: { id: -1002222222222, title: "Affitti Milano Città Studi" },
  fisica: { id: -1003333333333, title: "Fisica Tecnica e Impianti" },
  design: { id: -1004444444444, title: "Design della Comunicazione, primo anno" },
  matricole: { id: -1005555555555, title: "Matricole Politecnico 2026/27" },
}

const person = (id: number, name: string, username: string | null = null) => ({ id, name, username })
const AGENT = { id: 1, name: "Agent Mode" }

type Seed = Pick<Stored, "kind" | "target" | "chat"> &
  Partial<Omit<Stored, "message" | "review">> & {
    /** How long ago the card was posted. */
    ago: number
    text?: string | null
    media?: string
    translation?: ItemTranslation | null
    review?: Partial<ItemReview>
  }

function item(index: number, { ago, text, media, translation = null, review, ...seed }: Seed, now: number): Stored {
  const at = now - ago
  const chat = String(seed.chat.id).replace("-100", "")
  const link = (message: number) => `https://t.me/c/${chat}/${message}`
  const deleted = seed.kind === "campaign_review" && review?.messageDeleted !== false
  return {
    id: `sample-item-${index}`,
    openedAt: new Date(at),
    expiresAt: new Date(at + (seed.kind === "granted_message" ? 2 * DAY : 30 * DAY)),
    reporter: null,
    cardUrl: `https://t.me/c/1999999999/${100 + index}`,
    message:
      text === undefined
        ? null
        : {
            text,
            translation,
            media: media ?? null,
            sentAt: new Date(at - 3 * MINUTE),
            url: deleted ? null : link(4000 + index),
          },
    review:
      seed.kind === "campaign_review"
        ? {
            source: "message",
            suspicion: "medium",
            reasons: [],
            topics: [],
            hiddenLinks: [],
            edit: null,
            messageDeleted: text === undefined ? null : true,
            attempts: 1,
            firstAttemptAt: null,
            mutedUntil: null,
            joinedAt: null,
            ...review,
          }
        : null,
    contentCleared: false,
    done: [],
    resolution: null,
    ...seed,
  }
}

function seedItems(now: number): Stored[] {
  const by = (name: string, id: number) => ({ id, name })
  const ended = (ago: number, outcome: ItemOutcome, who: { id: number; name: string } | null, via = "telegram") =>
    ({ outcome, at: new Date(now - ago), via: via === "dashboard" ? "dashboard" : "telegram", by: who }) as const
  const seeds: Seed[] = [
    {
      kind: "report",
      ago: 6 * MINUTE,
      target: person(7100000001, "Marco Esempio", "marco_esempio"),
      chat: GROUPS.analisi,
      reporter: person(7100000002, "Giulia Prova", "giuliaprova"),
      text: "Vendo soluzioni complete dell'esame di gennaio, 50€ e te le mando stasera. Scrivetemi in privato, posti limitati!!",
    },
    {
      kind: "report",
      ago: 2 * HOUR,
      target: person(7100000003, "Dario Finto"),
      chat: GROUPS.affitti,
      reporter: person(7100000004, "Sara Inventata", "sarainv"),
      text: "Stanza singola in zona Lambrate, 350€ tutto incluso.\n\nPer bloccarla serve la caparra oggi stesso su conto estero, poi vi mando il contratto e le chiavi per posta. Non faccio visite perché al momento sono fuori per lavoro, ma vi giro le foto e la planimetria.\n\nSolo studenti seri, no perditempo. Chi versa prima ha la precedenza: ho già altre dieci persone interessate e non posso aspettare.\n\nPrezzo valido fino a stasera.",
      media: "photo",
      answer: "refused",
    },
    {
      kind: "report",
      ago: 5 * HOUR,
      target: person(7100000005, "Elena Campione", "elena_c"),
      chat: GROUPS.design,
      reporter: person(7100000006, "Paolo Segnaposto"),
      text: null,
      media: "sticker",
      answer: "ended",
    },
    {
      kind: "report",
      ago: 6 * HOUR,
      target: person(7100000021, "Camille Exemple", "camille_ex"),
      chat: GROUPS.analisi,
      reporter: person(7100000002, "Giulia Prova", "giuliaprova"),
      text: "Bonjour à tous, je vends les solutions de l'examen de janvier. Écrivez-moi en privé, places limitées !",
      translation: {
        text: "Hello everyone, I'm selling the solutions to the January exam. Write to me privately, limited places!",
        from: "fr",
      },
    },
    {
      kind: "campaign_review",
      ago: 11 * MINUTE,
      target: person(7100000007, "PG电子 注册送", null),
      chat: GROUPS.matricole,
      text: "来收米 日入9K 两分钟一单 @example_contact",
      translation: {
        text: "Come and collect money, 9K a day, two minutes per order @example_contact",
        from: "zh-Hans",
      },
      review: {
        suspicion: "high",
        attempts: 3,
        firstAttemptAt: new Date(now - 5 * HOUR),
        reasons: [
          "It uses phrases that only this kind of advertisement uses",
          "It mentions an account outside the group",
          "The same text came from 3 accounts in 2 groups in the last few hours",
        ],
        topics: ["Recruiting people to move money through their bank accounts", "Promises of easy daily earnings"],
        mutedUntil: new Date(now - 11 * MINUTE + DAY),
        joinedAt: new Date(now - 6 * HOUR),
      },
    },
    {
      kind: "campaign_review",
      ago: 3 * HOUR,
      target: person(7100000008, "Yu Esempio", "yu_example"),
      chat: GROUPS.fisica,
      text: "Cheap iPhone 17, student price, today only",
      review: {
        reasons: ["It was edited into an advertisement 40 seconds after posting", "It hides a link behind a word"],
        hiddenLinks: ["https://shop.example.com/iphone?ref=9931"],
        edit: { originalText: "ciao a tutti", secondsAfterPost: 40 },
        mutedUntil: new Date(now - 3 * HOUR + 10 * MINUTE),
        messageDeleted: false,
      },
      answer: "timeout",
    },
    {
      kind: "campaign_review",
      ago: 9 * HOUR,
      target: person(7100000009, "Guadagna Subito 500€", null),
      chat: GROUPS.matricole,
      review: {
        source: "member_join",
        suspicion: "low",
        reasons: ["The display name reads like an advertisement"],
        joinedAt: new Date(now - 9 * HOUR),
      },
    },
    {
      kind: "granted_message",
      ago: 40 * MINUTE,
      target: person(7100000010, "Associazione Di Prova", "assoprova"),
      chat: GROUPS.design,
      text: "Stasera alle 18 aperitivo di benvenuto in Bovisa, iscrizioni su https://example.org/aperitivo",
    },
    {
      kind: "granted_message",
      ago: 7 * HOUR,
      target: person(7100000011, "Radio Finta"),
      chat: GROUPS.analisi,
      text: "Cerchiamo voci per il nuovo programma del mercoledì.",
      media: "video",
      done: ["interrupt"],
    },
    {
      kind: "report",
      ago: 26 * HOUR,
      target: person(7100000012, "Luca Prototipo", "lucaproto"),
      chat: GROUPS.analisi,
      reporter: person(7100000002, "Giulia Prova", "giuliaprova"),
      text: "Qualcuno ha gli appunti di ieri?",
      resolution: ended(25 * HOUR, "ignored", by("Anna Moderatrice", 7100000020)),
    },
    {
      kind: "campaign_review",
      ago: 30 * HOUR,
      target: person(7100000013, "Crypto Finta"),
      chat: GROUPS.matricole,
      text: "Investi 100€ e ne prendi 900 in due giorni",
      review: {
        suspicion: "high",
        reasons: ["It uses phrases that only this kind of advertisement uses"],
        mutedUntil: new Date(now - 30 * HOUR + 10 * MINUTE),
      },
      resolution: ended(29 * HOUR, "confirmed", by("Anna Moderatrice", 7100000020), "dashboard"),
    },
    {
      kind: "campaign_review",
      ago: 31 * HOUR,
      target: person(7100000014, "Wei Campione", "weic"),
      chat: GROUPS.fisica,
      text: "有没有兼职推荐？想周末打工",
      review: {
        reasons: ["The account joined minutes before writing"],
        mutedUntil: new Date(now - 31 * HOUR + 10 * MINUTE),
      },
      resolution: ended(30 * HOUR, "released", by("Bruno Moderatore", 7100000021)),
    },
    {
      kind: "report",
      ago: 12 * DAY,
      target: person(7100000015, "Utente Di Prova"),
      chat: GROUPS.affitti,
      reporter: person(7100000004, "Sara Inventata", "sarainv"),
      contentCleared: true,
      resolution: ended(12 * DAY - HOUR, "ban_all", by("Bruno Moderatore", 7100000021)),
    },
    {
      kind: "report",
      ago: 34 * DAY,
      target: { id: 7100000016, name: null, username: null },
      chat: { id: -1006666666666, title: null },
      reporter: { id: 7100000017, name: null, username: null },
      contentCleared: true,
    },
  ]
  return seeds.map((seed, index) => item(index + 1, seed, now))
}

function seedLog(now: number): LogRecord[] {
  const row = (
    id: number,
    ago: number,
    type: LogType,
    target: LogRecord["target"],
    group: LogRecord["group"],
    rest: Partial<LogRecord>
  ): LogRecord => ({
    id,
    createdAt: new Date(now - ago),
    type,
    target,
    group,
    until: null,
    reason: null,
    basis: "idp_permission",
    review: null,
    actor: null,
    ...rest,
  })
  const anna = { id: 7100000020, name: "Anna Moderatrice (@annamoderatrice)" }
  const bruno = { id: 7100000021, name: "Bruno Moderatore (@brunomoderatore)" }
  return [
    row(912, 11 * MINUTE, "mute", { id: 7100000007, name: "PG电子 注册送" }, GROUPS.matricole, {
      basis: "automatic",
      until: new Date(now - 11 * MINUTE + DAY),
      reason: "Campaign spam: waiting for a moderator",
    }),
    row(911, 3 * HOUR, "mute", { id: 7100000008, name: "Yu Esempio" }, GROUPS.fisica, {
      basis: "automatic",
      until: new Date(now - 3 * HOUR + 10 * MINUTE),
      reason: "Campaign spam: waiting for a moderator",
    }),
    row(910, 29 * HOUR, "ban_all", { id: 7100000013, name: "Crypto Finta" }, null, {
      actor: anna,
      reason: "Confirmed campaign spam",
    }),
    row(909, 30 * HOUR, "unmute", { id: 7100000014, name: "Wei Campione" }, GROUPS.fisica, { actor: bruno }),
    row(908, 2 * DAY, "kick", { id: 7100000018, name: "Ospite Finto" }, GROUPS.design, {
      actor: bruno,
      reason: "[REPORT] resolved with kick",
      review: "permission_missing",
    }),
    row(907, 3 * DAY, "ban", { id: 7100000019, name: null }, GROUPS.affitti, {
      actor: anna,
      basis: "telegram_chat_admin",
      reason: "Truffa sugli affitti",
      review: "unverified",
    }),
    row(906, 4 * DAY, "unban", { id: 7100000012, name: "Luca Prototipo (@lucaproto)" }, GROUPS.analisi, {
      basis: "telegram_ui",
    }),
  ]
}

const start = Date.now()
let items = seedItems(start)
const log = seedLog(start)

export function fakeModerationApi(permissions: readonly string[]): ModerationApi {
  const isOpen = (stored: Stored) => stored.resolution === null && stored.expiresAt.getTime() > Date.now()
  const view = ({ answer: _answer, ...stored }: Stored): ModerationItem => ({
    ...stored,
    actions: isOpen({ ...stored })
      ? ITEM_ACTIONS.filter((action) => {
          if (stored.done.includes(action)) return false
          return PERMISSION[stored.kind][action]?.some((permission) => permissions.includes(permission)) ?? false
        })
      : [],
  })
  /** Newest first: by when it opened while it waits, by when it ended after. */
  const sortedAt = (stored: Stored) =>
    (isOpen(stored) ? stored.openedAt : (stored.resolution?.at ?? stored.expiresAt)).getTime()
  const replace = (next: Stored) => {
    items = items.map((stored) => (stored.id === next.id ? next : stored))
    return view(next)
  }

  return {
    list: async ({ state, kind }) => ({
      items: items
        .filter((stored) => isOpen(stored) === (state === "open") && (kind === undefined || stored.kind === kind))
        .sort((a, b) => sortedAt(b) - sortedAt(a))
        .map(view)
        .slice(0, PAGE),
      nextCursor: null,
    }),
    openCounts: async () => {
      const count = (kind: ItemKind) => items.filter((stored) => stored.kind === kind && isOpen(stored)).length
      return {
        report: count("report"),
        campaign_review: count("campaign_review"),
        granted_message: count("granted_message"),
      }
    },
    act: async ({ id, action }) => {
      const find = () => items.find((candidate) => candidate.id === id)
      const asked = find()
      if (!asked) return { refusal: "This item does not exist" }
      if (!view(asked).actions.includes(action) && isOpen(asked)) return { refusal: "Missing permission" }
      if (!isOpen(asked)) return { error: "ended", message: null, item: view(asked) }
      // As long as the bot takes to answer: another tab may act on the card meanwhile.
      await new Promise((resolve) => setTimeout(resolve, 600))
      const stored = find() ?? asked
      if (!view(stored).actions.includes(action)) {
        const error = isOpen(stored) ? "refused" : "ended"
        return { error, message: null, item: view(stored) }
      }
      if (stored.answer === "refused" && action === "delete") {
        const message = "Message older than 48h, bots cannot delete it: delete it manually"
        return { error: "refused", message, item: view(stored) }
      }
      if (stored.answer === "timeout") return { error: "timeout", message: null, item: view(stored) }
      if (stored.answer === "ended") {
        const by = { id: 7100000020, name: "Anna Moderatrice" }
        const handled = { outcome: "kicked", at: new Date(), via: "telegram", by } as const
        return { error: "ended", message: null, item: replace({ ...stored, resolution: handled }) }
      }
      const resolution = (outcome: ItemOutcome) => ({ outcome, at: new Date(), via: "dashboard" as const, by: AGENT })
      if (stored.kind === "granted_message") {
        const done = [...stored.done, action]
        const finished = done.length === Object.keys(PERMISSION.granted_message).length
        const next = { ...stored, done, resolution: finished ? resolution("handled") : null }
        return { error: null, message: null, item: replace(next) }
      }
      return {
        error: null,
        message: null,
        item: replace({ ...stored, resolution: resolution(OUTCOME[action] ?? "handled") }),
      }
    },
    log: async ({ type, view: filter }) => ({
      records: log.filter(
        (record) =>
          (type === undefined || record.type === type) &&
          (filter === undefined ||
            (filter === "review"
              ? record.review !== null
              : (record.basis === "automatic") === (filter === "automatic")))
      ),
      nextCursor: null,
    }),
  }
}
