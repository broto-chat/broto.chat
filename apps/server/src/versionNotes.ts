import type { StepAfter } from '@broto/types/versions'
import { compareVersion } from './health'

const NOTES: Record<string, string[]> = {
  '0.2.0': [
    "The Server screen shows the server's health, with backup, HTTPS and disk.",
    'The inbox warns you when the server needs you.',
  ],
  '0.2.1': [
    'A new server version shows at the top of the screen, with Update now, and installs by itself overnight.',
    'Several Claude accounts per login, and each agent picks the AI it uses.',
    'Agents speak in channels, call colleagues with @ and ask with options.',
    'Integrations: outside apps write to channels with their own token.',
  ],
  '0.2.2': [
    'Every agent has a computer with a browser: on a VPS, the machine This server turns on by itself.',
    'When only you can do something on the screen, the agent asks: you take over, do it and hand it back, and it carries on.',
    'Only whoever manages an agent takes over its screen.',
  ],
  '0.2.3': [
    "What the agent's browser downloads (spreadsheets, PDFs, reports) arrives in the conversation for you to open.",
    'Reading GitHub, Jira and Confluence no longer asks for an ok, and "always approve" covers identical requests.',
    'With GitHub connected, agents clone, commit, push and open PRs from the terminal, with no key in the vault.',
  ],
  '0.2.4': [
    "Agents know the team's connected GitHub already works in the terminal, and the VPS gets git for them.",
  ],
  '0.2.5': [
    'Agents run servers and builds in the background and come back to the conversation when they finish.',
    'Agents come back when a page changes or when they call one of their return links.',
    'Long work goes to the background, and the agent keeps replying meanwhile.',
    "The agent's computer comes with Node, pnpm, Python and compilers, and a shared folder.",
    'Voice messages, polls and phone notifications.',
  ],
  '0.2.6': [
    "Agents using Claude Code can run commands again: the ok request shows in the conversation and the team's GitHub works.",
  ],
  '0.2.7': ['Vault keys that a background process prints arrive hidden in the conversation.'],
  '0.2.8': [
    'A proper inbox: what waits for you stays on top, with approve, reply and vote right there.',
    'Project contract: with a broto.json in the repository, the agent checks tests and rules and only opens the PR when everything passes.',
    'Proof on the task: screenshots, video and a state diagram to review the work running, and the Make it a project rule button.',
    'Up to 50 agents at the same time, with what you ask for at the front of the queue and the Work, Operation panel.',
  ],
  '0.2.9': [
    'An agent that calls another with @ in its reply wakes the colleague, and the PM, dev and QA flow moves on its own.',
    'In a channel, without @, whoever is already in the conversation replies; "Lia, ..." also calls.',
    'Whoever says they will come back later gets the follow-up scheduled, and a repeated status is not sent again.',
    'Approve the rest of this work: one ok releases the next requests that can be undone.',
  ],
  '0.2.10': [
    "Each agent's computer has a desktop: bar, dock with browser, files and terminal.",
    'The screen thumbnail no longer flickers and never turns the screen on just to show itself.',
    'The agent types the vault login it received straight into the page field, without seeing the password.',
    'A request for help on the screen waits up to 30 minutes, and an ok that arrives later wakes the agent.',
  ],
  '0.2.11': [
    'Bring your team from another agent manager, or take this one with you, in Settings › Bring and take the team.',
    'Skills from a GitHub link, reactions on messages and read-only queries to a Postgres database from the vault.',
    'The notch gained motion: the island opens with a spring, the Brotos slide between views and each card has its own color.',
    'A Claude account at its limit now says when it comes back and moves on to the next account; delivered videos and zips open correctly.',
  ],
  '0.2.12': [
    'Phone app for iPhone and Android: live conversations, Inbox with approve, agents, tasks and notifications, with the Broto just like on the computer.',
    'Bring your team from another manager or the Claude Code agents, in Settings › Bring and take the team.',
    'Routines triggered by GitHub events, and scheduled messages that go out at the time you choose.',
    'Project loop in the Operation panel: what came in, what came back and how long it took, per repository.',
    'Export the conversation as Markdown, and the desktop app got a new icon.',
  ],
  '0.2.13': [
    'With the whole team working, the screen no longer freezes: only the Brotos that matter at that moment move.',
    "The agents' machine no longer drops when the computer is busy, and the commands in between are not lost.",
    'A task that sends work to the background waits for it, instead of going to review with nothing done.',
    'Installing on a VPS: the welcome screen builds the command with a domain or Tailscale, and the phone says why a link does not work.',
  ],
  '0.2.14': [
    'The notch is now only for the right hand: one Broto, the number of what needs you and notices only from it, without covering the camera.',
    'Approve, answer questions and talk to the right hand through the notch, without opening the app.',
    'The notch reached Windows: a floating island at the top of the screen.',
    "The agents' questions show up on Home, and background work can take up to 3 hours.",
  ],
  '0.2.15': [
    'broto.chat now lives at github.com/broto-chat/broto.chat: updates and installation come from there.',
    'New icon: the Broto peeking, on Mac, Windows, Linux and the phone.',
  ],
  '0.2.16': [
    'Notch: opens when the mouse stops on it, not on every pass, and closes when the mouse leaves.',
    'The notch shows the workspace open in the app and warns right away when the right hand cannot reply.',
    'The notch appears on every screen, and in the settings you choose which ones.',
  ],
  '0.2.17': [
    'Apps: connect another account of the same app, reconnect without losing who uses it and send extra headers.',
    'Datadog in the app store, and the GitHub token with the Create token button.',
    'Installers: .dmg on Mac, an installer on Windows and .deb on Linux.',
  ],
  '0.2.18': [
    'On a Mac without a notch, the notch appears drawn at the top of the screen, in place of the pill.',
  ],
  '0.2.19': [
    'Your account gets smooth profile icons: pick the shape and the color. The default is the golden Broto.',
    "The workspace shows the team's logo or its own symbol, in place of the initials.",
  ],
  '0.2.20': [
    'Dev and QA created through the conversation are born with a terminal, and those without say what is missing and who can grant it.',
    "Agents use GitHub through git and gh, install what is missing without asking, and what one delivers reaches the others' folder.",
    'Less noise: one ok request at a time saying what for, and the task does not loop back by itself when the agent is waiting for someone.',
    'Times always in your time zone, the on-screen help request does not expire, and the AI account limit resumes by itself.',
  ],
  '0.2.21': [
    'Dictation in any conversation, with the voice engine chosen per workspace.',
    'The ask field always stays under the open notch, and the conversation disappears when you switch workspace.',
    'A team on the same machine without bringing it down: installing, building and testing take turns, and the disk is checked first.',
    'With the AI account at its limit or the machine out, the work waits and resumes by itself, without repeating notices.',
  ],
  '0.2.22': [
    'Live dictation: the text appears in the field while you speak.',
    'Meetings: record the call without a bot, follow the live transcript and get notes with decisions and next steps.',
    'Ask about your meetings, choose the notes model and follow Google Calendar, with a notice at the time of each meeting.',
    'In the notch: the recording in progress, the calendar reminder, the identified call and the notes ready.',
  ],
  '0.2.23': [
    'Settings organized into You, Workspace and Agents, with Overview, search by setting and undo.',
    'Where broto runs: server, this computer, machines and phone on a single page.',
    "In each app, what the agents did: the last use, the week's failures and each call.",
    'A new VPS shows the price, and the app asks what to do when the local server does not start.',
  ],
  '0.2.24': [
    'Agents read the task board: the list with owner and state, and each whole task.',
    'Fewer "still stalled": a status with no news goes out only once.',
    "On Mac, the agents' browser works without a screen, without touching yours.",
    'CI checks the title and the co-author of each PR.',
  ],
  '0.2.25': [
    'Meetings in the app listen to the others on the call again, not just your microphone.',
    "Without permission for the computer's sound, the meeting warns you and opens the Mac Settings.",
  ],
  '0.2.26': [
    'Disk almost full: the agents stop by themselves before anything is written halfway.',
    'The app shows how much space is left and resumes by itself when you free up space.',
  ],
  '0.2.27': [
    'The PM moves the board: state, owner, priority and repeated tasks, always with the reason.',
    'Reconnecting the AI account no longer drops whoever is working: the work waits and carries on.',
    'In a channel, whoever you call replies; the others stay quiet.',
  ],
  '0.2.28': [
    'In the desktop app, the sign-in shows where you are signing in and switches between this computer and your servers.',
    'The menu bar gets Go to, with the same list, to switch without leaving the account.',
  ],
  '0.2.29': [
    "Meetings on Mac: the computer's sound no longer drops when the headphones or the sound output change.",
    'Nothing is lost: the audio is kept, what did not reach the server goes later, and a meeting left open can continue.',
    'More accurate transcript: segments at natural pauses, without the phrases the engine makes up and with the echo removed word by word.',
    'The notch knows which app is on the call, asks once and stops recording when it ends.',
    'Next steps become board tasks, the right names go into the dictionary and each topic in the notes opens the speech it came from.',
  ],
  '0.2.30': [
    'The team tidies itself: it cleans up idle working copies and only asks what is a decision, on the Organization screen.',
    'Agents search the code, read files in pieces and edit only the piece that changes.',
    'Connecting Datadog no longer freezes Claude Code: the app joins with only the default group of tools.',
  ],
  '0.2.31': [
    "An app with many tools no longer freezes Claude Code: the agent finds the app's tool when it needs it.",
    "Talk to the agent by voice, and it replies speaking, with this server's voice.",
    'When an agent does not finish, the reason shows clearly, with what to do.',
  ],
  '0.2.32': [
    'The new version shows in a pill at the foot of the sidebar, with the download percentage, and an almost full disk gets a notice there.',
    'AI and usage shows the providers at the top: what each one has, how many agents use it and what needs attention.',
    'In the notch, right-clicking the island removes the notch, and the trackpad taps when a request arrives.',
  ],
  '0.2.33': [
    'AWS credential in the vault: each command receives only a 15-minute session, never the key.',
    'LaunchDarkly and Cloudflare in the app store, starting read-only.',
    'The favicon is now the app icon.',
  ],
  '0.2.34': [
    'Codex as a provider: agents work with your ChatGPT plan or with an OpenAI key.',
    'In AI and usage, install Codex on this server with a button and connect the account with the ChatGPT code.',
  ],
  '0.2.35': [
    'The Datadog connection made before 0.2.30 fixes itself: it leaves the group with hundreds of tools and stays on the default, with no need to sign in again.',
  ],
  '0.2.36': ['Choose the size of the open notch in Settings › This computer: smaller, default or larger.'],
  '0.2.37': [
    'The desktop app runs a single server and closes by itself the ones left over from old launches.',
    'Agents do not pile up automatic work, and a stalled task gets a note before turning into a question.',
    'The independent verifier reviews deliveries by itself, and the verdict shows in the operation panel.',
  ],
  '0.2.38': [
    "In a repository without a contract, the agent opens a separate pull request with one, with gates from the project's own passing checks.",
    'Rule packs by stack: large files stop growing, and React projects can adopt effects only in named hooks.',
    'Connection errors show inside the entry card, and the desktop app keeps a single local server even when an update takes long.',
  ],
  '0.2.39': [
    'An update no longer leaves the app unable to open: databases from version 0.2.38 or from development builds open again and keep their data.',
    'New look across the app: one sidebar with names, and redesigned Home, Inbox, conversations, Work, Library, Team and Settings.',
    "The agent's computer opens in full screen, showing what it is doing.",
    'Settings show processor, memory and disk of each machine, who is working on it and the health of the server.',
    'Each AI account shows how much of its 5-hour and weekly limits is used, and when they renew.',
    'Agents read the text of attached PDF, Word, Excel and PowerPoint files.',
    'Work, Routines lists what stopped, for whoever manages the team to turn back on or discard.',
    'With Claude Code, a message that starts with two hyphens is no longer read as a setting.',
    'Routines triggered by a link or by GitHub now ask for your ok before commands, sending, deleting, money, writing to apps and opening addresses, even with an Autonomous agent. Whoever approves for the agent can mark the source as their own in the routine.',
    'With an official OpenAI account, the models are now gpt-6.2-sol, gpt-6.1-terra and gpt-6-luna. An agent saved with gpt-5 or gpt-5-mini gets an error saying which one to pick.',
    "The agent's web tools and the browser on its computer now open an internal network address only when the server owner allows it in Settings › Behavior, even if it is on the agent's site list. Each exception is an exact host, with or without a port: for a development server, add localhost and its port (allowing 127.0.0.1 does not allow localhost).",
    "The AI login and AI keys set up on the server now work only for the server owner's teams. Other teams need to connect their own AI account or save their own key.",
    "If you saved only an AI or voice address in the vault, or picked another voice service in the voice settings, save a key for it too: the keys set up on the server now work only with the server's own addresses.",
    'For an agent with management access, only people who can change the team settings can now change its skills, memories and routines, or ask it to remember something or come back later.',
    'On a Mac, commands that agents run in the desktop app can write only to the agent folders and the shared folder.',
    'A vault key is filled in only on the site saved with it. A key with no site works only in the terminal: add the site in the vault if an agent uses it on a page.',
    'An invitation can be accepted only by the account with the invited email.',
  ],
}

const STEPS: Record<string, StepAfter[]> = {}

export interface NotesSince {
  versoes: { versao: string; notas: string[] }[]
  passos: StepAfter[]
}

export const versionNotes = (version: string): string[] => NOTES[version] ?? []

export function notesSince(
  seen: string | null,
  current: string,
  notes: Record<string, string[]> = NOTES,
  steps: Record<string, StepAfter[]> = STEPS,
): NotesSince {
  const versions = [...new Set([...Object.keys(notes), ...Object.keys(steps)])]
    .filter((v) => compareVersion(v, current) <= 0 && (seen ? compareVersion(v, seen) > 0 : v === current))
    .sort((a, b) => compareVersion(b, a))
  const types = new Set<string>()
  const together: StepAfter[] = []
  for (const v of versions)
    for (const p of steps[v] ?? []) {
      if (types.has(p.tipo)) continue
      types.add(p.tipo)
      together.push(p)
    }
  return {
    versoes: versions.map((v) => ({ versao: v, notas: notes[v] ?? [] })).filter((v) => v.notas.length > 0),
    passos: together,
  }
}
