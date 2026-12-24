/** `guarded` is true while a page holds answers that are not in the database yet. */
export const leave = { guarded: false }

/** Asks before those answers are lost. */
export const mayLeave = () => !leave.guarded || confirm('Leave this page? The answers are not in an envelope yet, and they will be lost.')
