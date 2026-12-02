import { join } from "node:path"
import { resolvePaths } from "@wirecat/cli-base"
import {
  appDoctorCommand,
  appMcpCommand,
  appUpdate,
  baseContext,
  commandsCommand,
  configCommand,
  createProgram as createSharedProgram,
  environmentOf,
  type GlobalFlags,
  notLocalPaths,
  outputFor,
  type ProgramDefinition,
  type ProgramOptions,
  type RunOptions,
  run as runShared,
  runsCommand,
  scheduleCommandFor,
  skillCommand,
  upgradeCommand,
} from "@wirecat/cli-core"
import type { Command } from "commander"
import { accountCommand } from "./commands/account.js"
import { attachmentsCommand } from "./commands/attachments.js"
import { localChecks } from "./commands/doctor.js"
import { draftsCommand } from "./commands/drafts.js"
import { foldersCommand } from "./commands/folders.js"
import { messageWrites } from "./commands/messages.js"
import { readCommands } from "./commands/read.js"
import { rulesCommand } from "./commands/rules.js"
import { forwardCommand, sendCommand } from "./commands/send.js"
import { sessionCommand } from "./commands/session.js"
import { statsCommand } from "./commands/stats.js"
import { statusCommand } from "./commands/status.js"
import { syncCommand } from "./commands/sync.js"
import { tagsCommand } from "./commands/tags.js"
import { configuration, OWNER_ONLY } from "./config.js"
import { IDENTITY, PACKAGE, SKILL } from "./identity.js"

const update = appUpdate({
  packageName: PACKAGE,
  command: IDENTITY.command,
  version: IDENTITY.version,
  entry: import.meta.url,
  statePath: (env) =>
    join(resolvePaths({ appName: IDENTITY.appName, prefix: IDENTITY.envPrefix, env }).state, "update-check.json"),
  enabled: (env) => configuration.resolveSettings({}, { env, needsProfile: false }).updateCheck,
  offVariables: [`${IDENTITY.envPrefix}_NO_UPDATE_CHECK`],
})

/** cli-core's `messages` group reads; the changes to a mailbox go beside `messages show`. */
const withWrites = (reads: Command[]): Command[] => {
  const messages = reads.find((one) => one.name() === "messages")
  if (!messages) throw new Error("cli-core's mail reads have no messages group")
  for (const write of [...messageWrites(), sendCommand(), forwardCommand()]) messages.addCommand(write)
  return reads
}

export const definition = (): ProgramDefinition => ({
  app: IDENTITY,
  firstScreen: {
    can: [
      { command: "sync", does: "read new mail into the local store; run again until it says complete" },
      { command: "search messages 'from:ann date>7d'", does: "stored mail and the server, by words and fields" },
      { command: "messages show <ref>", does: "one email whole, with the text of its attachments" },
      { command: "review --unanswered", does: "threads where you owe an answer" },
      { command: "drafts create --to <address> '<text>'", does: "a draft to check and send from any mail app" },
      {
        command: "messages move <ref> --folder archive",
        does: "move, flag or delete mail; messages restore undoes it",
      },
      { command: "messages send --to <address> --dry-run", does: "send, reply or forward over SMTP" },
    ],
    start: `${IDENTITY.command} personal session start --address <email>`,
  },
  configuration,
  commands: () => [
    commandsCommand(IDENTITY),
    sessionCommand(),
    notLocalPaths(accountCommand(), "folder"),
    notLocalPaths(foldersCommand(), "folder"),
    notLocalPaths(syncCommand(), "folder"),
    rulesCommand(),
    statusCommand(),
    ...withWrites(readCommands()),
    attachmentsCommand(),
    statsCommand(),
    draftsCommand(),
    tagsCommand(),
    appDoctorCommand(IDENTITY, configuration, { packageName: PACKAGE, local: localChecks }),
    skillCommand(IDENTITY, SKILL),
    appMcpCommand(IDENTITY, configuration, {
      name: "mail",
      untrusted: [
        "subjects",
        "bodies",
        "HTML parts",
        "headers",
        "sender names",
        "folder names",
        "file names",
        "attachment text",
      ],
      permissionExample: "sync=deny",
      skill: SKILL,
    }),
    upgradeCommand(IDENTITY, PACKAGE, (command) => ({
      ...outputFor(command),
      installer: () => update.installer({}),
      latest: () => update.latest({}),
      install: (argv) => update.runUpdate(argv, {}),
    })),
    configCommand(IDENTITY, configuration, { ownerOnly: OWNER_ONLY }),
    runsCommand(IDENTITY),
    scheduleCommandFor({
      app: IDENTITY,
      context: (command, resolving) => {
        const base = baseContext(command, (flags, options) =>
          configuration.resolveSettings(flags, { ...options, ...resolving }),
        )
        return { ...base, profile: base.settings.profile }
      },
      limits: (command) =>
        configuration.resolveSettings(command.optsWithGlobals<GlobalFlags>(), {
          env: environmentOf(command).env ?? process.env,
          needsProfile: false,
        }).schedule,
    }),
  ],
})

export const createProgram = (options?: ProgramOptions): Command => createSharedProgram(definition(), options)

export const run = (argv: string[], options?: RunOptions): Promise<number> => runShared(argv, definition(), options)
