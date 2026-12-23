# 0086. The inbox on its own page and the requests waiting on you

- Status: accepted
- Date: 2026-12-15

## Context

The inbox lived inside Home and only carried approval requests, proposals, reviews, mentions,
failures, deliveries and wiki pages. Three things were left out:

- **Questions with options** and **polls** from agents waited on the person, but only showed up in
  the conversation where they were made.
- **Direct messages** and **replies in threads** of the person had no place other than the
  conversation list.
- An agent stopped waiting for an approval showed the padlock in the list, but the direct
  conversation with it did not show the request when it had been made in a channel, in a thread or
  in a routine with no conversation. The person opened the agent and could not find what to approve.

## Decision

1. **Its own page**, "Inbox" in the rail, at `/caixa`, with the counter of what waits on you. Home
   keeps the quick request and who is working.
2. **Waiting on you always stays on top**, with the action right there: approve or refuse, pick a
   question's option, vote in a poll, review. These are included:
   - approval requests, proposals, reviews and server problems (as before);
   - **questions with options** with no choice, from any conversation of the person, as long as no
     person has written after it in the same conversation and thread;
   - **open polls** the person has not voted in yet.
3. **The rest by day** (today, yesterday, this week, earlier), with what has not been seen yet
   marked: mentions in channels, **unread direct messages** (one line per conversation) and
   **replies in threads** the person wrote in (one line per thread; whoever tagged them stays only
   as a mention). Each line says who, where and when. Filters: All, Waiting on you, Mentions,
   Direct, Threads, Problems.
4. **In the direct conversation with an agent**, its approval requests from anywhere appear in
   "Needs you" above the input, and its questions and polls from elsewhere appear with the answer
   right there and the link to where they were made.
5. The come-back summary stays work only: directs and threads stay out of it.

## Consequences

- Whoever sees an agent waiting finds what to approve on the agent itself or in the Inbox, without
  hunting for the conversation.
- The inbox makes two extra queries per load (open questions and thread replies), with a 14-day
  window and a row limit.
- A question answered in writing instead of through the card leaves the inbox when someone writes
  after it in the same conversation, even if it is not a direct answer.

## Notes

- Each item's key is stable: the same fact generates the same key, so what was read or archived
  does not come back.
- Only what happened inside the window enters, except pending approval requests, proposals and
  reviews, which always enter. An item that waits on you does not go away on reading or archiving.
- An agent that asks again in the same conversation and thread replaces the previous question: the
  person answers the newest one, not the same decision twice.
- Server health problems only appear to whoever manages the workspace settings.
- The wiki only enters when an agent edits a note; what people write they already know.
- An error stored with a CLI's raw output (Claude Code's JSON, for example) appears in the inbox as
  a short sentence in Portuguese; the raw text never goes on screen.
