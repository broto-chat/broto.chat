# 0153. Meeting notes for the team and the agents: next steps as data, change with a diff, right names, stored formats and the summary from before

Date: 2026-12-17 · Status: accepted

## Context

The AI notes were a single text:

- next steps had no state, and agents did not see them;
- redoing erased the previous version;
- asking for "shorter" required editing by hand;
- names the speech engine got wrong ("Lodi" for "Rodi") came back in every meeting;
- the link from a line to the transcript was a guess by common words;
- there was nothing to prepare the next meeting with the same people.

## Decision

1. **Next steps become data** (`reuniao_acoes`). Each line "- [ ] Owner: action (deadline)" in the notes becomes an action with owner, deadline, done and task.
   - The checkbox in the notes themselves marks done, and the text follows.
   - **"Make task"** puts the action on the workspace task board, where agents see it and can pick it up.
   - The meeting list shows the open next steps from all of them.
   - Redoing or editing the notes redoes the actions and keeps the done state and the task of those that remain.
2. **Change the notes with the diff in view:** "Shorten", "More detail" or a free request. The AI proposes, the screen shows what goes out and what comes in, and only "Apply" changes it.
3. **Right names** (`dicionario_voz`, in AI and usage › Voice):
   - they go into the speech engine context and the notes request ("fix what the transcript heard similarly");
   - **"Fix a name"** in the meeting replaces the name as a whole word in the transcript and the notes, and puts the right name in the dictionary.
4. **Each format keeps its version** (`reuniao_resumos`): switching format does not lose the previous one, and "Other versions" goes back to it.
5. **The format applies per calendar series.** A repeated Google event (`recurringEventId`) remembers the format chosen in the last meeting of the series.
6. **Notes from before:** the notes that already exist when recording starts are stored (`notas_inicio`). The request separates "before" from "during", and the focus is what changed. The person's "### " stay as topics and their bold is not lost.
7. **The summary from before the meeting:** in the calendar, for events with other people.
   - It comes from the notes of meetings in the last 90 days, up to 5: of the same series, with the same title or with someone in common.
   - It is an opening sentence and up to three points, in JSON. It is stored for 1 hour.
   - When recording that event, it goes at the start of the notes.
8. **Each topic in the notes cites the moment** in the transcript, like "[12:30]".
   - The mark leaves the text and becomes a button with the time, which opens the transcript at that line.
   - Without the mark, the guess by words remains.

## Consequences

- The task board receives what the person picks from the meetings: meetings stay only with whoever recorded them, and agents do not read the notes, only the task that was created.
- The dictionary applies to the whole workspace: any member adds, and whoever manages settings removes.
