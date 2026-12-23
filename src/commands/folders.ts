import { CliError } from "@wirecat/cli-base"
import { annotate } from "@wirecat/cli-base/commands"
import {
  answerEntity,
  baseContext,
  guardedWrite,
  guardFor,
  itemOf,
  LOCAL_READ,
  listOf,
  newOperationId,
  outputFor,
  ownerOnlyOption,
  REMOTE_READ,
  REMOTE_WRITE,
  renderAnswer,
  terminalAsker,
} from "@wirecat/cli-core"
import { Command } from "commander"
import * as v from "valibot"
import { configuration } from "../config.js"
import { IDENTITY } from "../identity.js"
import { type FolderStore, folderDeleted, folderRenamed } from "../mail/folder-changes.js"
import { folderNamed } from "../mail/organise.js"
import { DEFAULT_ORGANISE, providerFor, type SyncFolders } from "../providers.js"
import { openMailStore } from "../store.js"
import { closing, contextOf, openMail, refuseOffline } from "./context.js"

const mailFolder = v.strictObject({
  path: v.string(),
  name: v.string(),
  role: v.nullable(v.string()),
  messages: v.nullable(v.number()),
  unseen: v.nullable(v.number()),
})

const listCommand = () =>
  answerEntity(
    annotate(new Command("list"), {
      effects: REMOTE_READ,
      examples: [`${IDENTITY.command} personal folders list`, `${IDENTITY.command} personal folders list --json`],
    }),
    "mail_folder",
    mailFolder,
  )
    .summary("the folders with their role and message counts")
    .description("the folders of the mailbox with their role (inbox, sent, trash, ...) and message counts")
    .action(async function (this: Command) {
      const context = contextOf(this)
      refuseOffline(context.flags)
      const { backend } = await openMail(context)
      const folders = await closing(backend, () =>
        baseContext(this, configuration.resolveSettings).run(() => backend.folderList()),
      )
      renderAnswer(
        this,
        outputFor(this),
        listOf("folders list", { items: folders, limit: Math.max(1, folders.length), has_more: false }),
      )
    })

const folderChange = v.strictObject({
  action: v.picklist(["create", "rename", "delete"]),
  folder: v.string(),
  to: v.optional(v.string()),
  messages: v.optional(v.nullable(v.number())),
  applied: v.optional(v.boolean()),
  operation_id: v.optional(v.string()),
  hint: v.optional(v.string()),
})

type FolderAction = "create" | "rename" | "delete"

const ACTIONS = { create: "folder-create", rename: "folder-update", delete: "folder-delete" } as const

/** One change to the folders, under the write guard: the read-only lock, the profile's level and the journal. */
const changeFolder = async (
  command: Command,
  action: FolderAction,
  work: (
    writes: NonNullable<Awaited<ReturnType<typeof openMail>>["backend"]["writes"]>,
    folders: FolderList,
  ) => Promise<{
    /** Brings the store to what the server's folders are now. */
    follow?: (at: FolderStore, after: FolderList) => Promise<void>
    folder: string
    to?: string
    messages?: number | null
    applied?: boolean
  }>,
  preview?: (folders: FolderList) => { folder: string; messages: number | null } | undefined,
) => {
  const context = contextOf(command)
  refuseOffline(context.flags)
  const { backend } = await openMail(context)
  const base = baseContext(command, configuration.resolveSettings)
  const done = await closing(backend, () =>
    base.run(async () => {
      const writes = backend.writes
      if (!writes) throw new CliError("provider_unavailable", "this mailbox cannot be changed from here")
      const guard = guardFor(
        IDENTITY,
        { ...base.settings, permissionDefaults: configuration.permissions?.defaults ?? {} },
        (message) => outputFor(command).renderer.warn(message),
        context.env,
        terminalAsker(command),
      )
      const folders = await backend.folderList()
      const shown = preview?.(folders)
      if (shown) return { ...shown, applied: false, hint: "a preview: nothing changed; add --yes to delete it" }
      const operationId = newOperationId()
      const { mailbox } = context.settings
      const address = mailbox.address ?? ""
      // Opened first: a store that cannot be opened stops the change before the server makes it.
      const store = await openMailStore(context.env)
      context.environment.trackCloseable?.(store)
      return closing(store, async () => {
        const { follow, ...changed } = await guardedWrite(
          guard,
          { chatId: null, kind: "account", action: ACTIONS[action], key: `folders.${action}`, operationId },
          () => work(writes, folders),
        )
        const organise = providerFor(address, mailbox.host)?.organise ?? DEFAULT_ORGANISE
        const at: FolderStore = {
          store,
          key: { provider: "email", account: address.toLowerCase() },
          writes,
          labels: organise.labels === true,
          now: Date.now,
        }
        try {
          await follow?.(at, await backend.folderList())
        } catch (error) {
          outputFor(command).renderer.warn(
            `the server made the change, but the store did not follow (${error instanceof Error ? error.message : String(error)}), so search still shows the old folder`,
          )
        }
        return { ...changed, operation_id: operationId }
      })
    }),
  )
  renderAnswer(command, outputFor(command), itemOf({ action, ...done }))
}

type FolderList = Awaited<ReturnType<Awaited<ReturnType<typeof openMail>>["backend"]["folderList"]>>

const existing = (folders: FolderList, given: string) => {
  const found = folderNamed(folders, given)
  if (!found) throw new CliError("not_found", `no folder "${given}"; folders list shows them`, { param: "folder" })
  return found
}

const createCommand = () =>
  answerEntity(
    annotate(new Command("create"), {
      effects: REMOTE_WRITE,
      examples: [
        `${IDENTITY.command} personal folders create Receipts`,
        `${IDENTITY.command} personal folders create Work/2026`,
      ],
    }),
    "mail_folder_change",
    folderChange,
  )
    .summary("make a folder")
    .description("make a folder on the server; on Gmail it is a label")
    .argument("<folder>", "the folder's path; the server's separator (usually / or .) makes a subfolder")
    .action(async function (this: Command, folder: string) {
      await changeFolder(this, "create", async (writes, folders) => {
        if (folders.some(({ path }) => path === folder))
          throw new CliError("validation_error", `folder "${folder}" already exists`, { param: "folder" })
        await writes.createFolder(folder)
        return { folder }
      })
    })

const renameCommand = () =>
  answerEntity(
    annotate(new Command("rename"), {
      effects: REMOTE_WRITE,
      examples: [`${IDENTITY.command} personal folders rename Receipts Invoices`],
    }),
    "mail_folder_change",
    folderChange,
  )
    .summary("rename a folder")
    .description("rename a folder of your own on the server; the inbox and the special folders keep their names")
    .argument("<folder>", "the folder, by path or name")
    .argument("<name>", "its new path")
    .action(async function (this: Command, folder: string, name: string) {
      await changeFolder(this, "rename", async (writes, folders) => {
        const found = existing(folders, folder)
        if (found.role)
          throw new CliError("validation_error", `${found.path} is the ${found.role} folder; it keeps its name`)
        await writes.renameFolder(found.path, name)
        return {
          folder: found.path,
          to: name,
          follow: (at, after) => folderRenamed(at, folders, after, found.path, name),
        }
      })
    })

const deleteFolderCommand = () =>
  answerEntity(
    annotate(new Command("delete"), {
      effects: REMOTE_WRITE,
      examples: [`${IDENTITY.command} personal folders delete Old --yes`],
    }),
    "mail_folder_change",
    folderChange,
  )
    .summary("delete an empty folder")
    .description(
      "delete a folder of your own; it must be empty (move or delete its mail first), unless --allow-dangerous, " +
        "which loses that mail for good; a preview without --yes",
    )
    .argument("<folder>", "the folder, by path or name")
    .option("--yes", "delete it; without it, only a preview")
    .option("--dry-run", "only preview, even with --yes")
    .addOption(
      ownerOnlyOption(
        "--allow-dangerous",
        "delete a folder that still holds mail: that mail is gone for good, no restore",
      ),
    )
    .action(async function (this: Command, folder: string, options: { dryRun?: boolean }) {
      const given = this.optsWithGlobals<{ allowDangerous?: boolean; yes?: boolean }>()
      const dangerous = given.allowDangerous === true
      const emptyOrAllowed = (folders: FolderList) => {
        const found = existing(folders, folder)
        if (found.role) throw new CliError("validation_error", `${found.path} is the ${found.role} folder; it stays`)
        // A server that gives no count may still hold mail, so an unknown count is not taken for empty.
        if (found.messages !== 0 && !dangerous)
          throw new CliError(
            "validation_error",
            `${found.path} holds ${found.messages ?? "an unknown number of"} messages; move them out first (messages move --filter 'mailbox:"${found.path}"' --folder …), or the owner adds --allow-dangerous to lose them`,
            { reason: "mail.folder-not-empty" },
          )
        return found
      }
      const preview = options.dryRun === true || given.yes !== true
      await changeFolder(
        this,
        "delete",
        async (writes, folders) => {
          const found = emptyOrAllowed(folders)
          await writes.deleteFolder(found.path)
          return {
            folder: found.path,
            messages: found.messages,
            applied: true,
            follow: (at, after) => folderDeleted(at, folders, after, found.path),
          }
        },
        preview
          ? (folders) => {
              const found = emptyOrAllowed(folders)
              return { folder: found.path, messages: found.messages }
            }
          : undefined,
      )
    })

export const foldersCommand = (): Command =>
  annotate(new Command("folders"), { effects: LOCAL_READ })
    .description("the folders of this profile's mailbox")
    .addCommand(listCommand())
    .addCommand(createCommand())
    .addCommand(renameCommand())
    .addCommand(deleteFolderCommand())

/** The provider's folders by role (INBOX and Sent, All Mail on Gmail), unless the profile or `--folder` names some. */
export const foldersFor = async (
  explicit: string[] | undefined,
  configured: string[] | undefined,
  defaults: Pick<SyncFolders, "roles" | "otherwise">,
  list: () => Promise<{ path: string; role: string | null }[]>,
): Promise<string[]> => {
  if (explicit?.length) return explicit
  if (configured?.length) return configured
  const found = await list()
  const chosen = found.filter((folder) => folder.role && defaults.roles.includes(folder.role)).map(({ path }) => path)
  return chosen.length ? chosen : [defaults.otherwise]
}
