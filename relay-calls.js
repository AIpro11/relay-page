/**
 * PRIVATE: server-side voice calls (imported by relay-worker.js, deploy it next to that file).
 *
 * Every call is its own private group. A device can only be in a group if it started it or was
 * invited by someone already inside. Everything else gets `call-denied`.
 *
 *   call-join {to}   start a call with `to` (they are invited), or answer/rejoin a call with `to`
 *   call-join        answer or rejoin the newest call you were invited to, otherwise denied
 *   call-invite {to} a member adds one more person
 *   call-leave       leave the group
 *
 * Group record in storage: `cgroup:<id>` → { allowed: [device ids], at, idle }
 *   allowed  who may be in the group: the caller, whoever they called, and later invites
 *   at       last time someone joined or was invited (decides which call "join" picks)
 *   idle     0 while someone is inside, otherwise when the last person left.
 *            An empty group stays joinable for CALL_GRACE so a dropped connection can come back.
 *
 * Audio frames and keys are already encrypted by the devices; the server only passes them on.
 */
