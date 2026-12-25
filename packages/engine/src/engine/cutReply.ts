export const MAX_CUT_REPLIES = 3

export const notRun = (cut: boolean) =>
  cut
    ? 'Not run: your reply was cut at the length limit, so this call may be incomplete. Send it again, in smaller pieces.'
    : 'Not run: the arguments were not valid JSON. Send the call again.'
