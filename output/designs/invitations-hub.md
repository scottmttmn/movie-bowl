# Invitations Hub

Status: implemented, layout revised September 27 and again October 2, 2026
(see Information architecture; the October revision supersedes the sections on
`Waiting to join`, which is no longer a section). Proposed on September 2, 2026 and revised the same day
after design review. `/invites` now sends, accepts, declines and revokes:
`src/screens/InvitesPage.jsx` holds both sections, `useSentInvitations` owns the
sent side, and the owner-side writes go through `create_bowl_invites` and
`revoke_bowl_invite` as the "Required database work" section asked. Bowl
Settings keeps the roster and links in with `?bowl=<id>`.

This specification expands the existing `/invites` inbox into a stable,
global Invitations hub. It complements
[`dashboard-bowl-picker-and-home-bowl.md`](dashboard-bowl-picker-and-home-bowl.md),
which removes My Bowls from normal navigation. It preserves the current
owner-only invitation permissions, acceptance behavior, email delivery, and
invite-link model.

## Purpose

Give invitations a permanent, understandable home where a person can:

- respond to invitations they received;
- invite people to bowls they own; and
- manage invitations they sent that have not yet been accepted.

The hub separates **received** and **sent** invitations in its language and
layout. It does not combine invitations with members, public Add links, or
general notifications.

## Product decisions

| Question | Decision |
| --- | --- |
| Is Invitations always in the main menu? | Yes. The destination is stable whether or not anything is pending. |
| What does the navigation badge count? | Only received invitations waiting for this user to accept or decline. Sent invitations do not contribute to the badge. |
| Who can send? | A bowl owner can invite people to that owned bowl. Membership alone does not grant invitation authority. |
| Where are invitations sent? | From the global Invitations hub, with an explicit bowl destination. |
| What remains in Bowl Settings? | The member roster and member removal. Its invitation area becomes a contextual link into the hub with that bowl preselected. |
| Where are sent invitations managed? | In the hub's `Waiting to join` section, where the owner can copy a link or revoke. |
| How are invitations created and revoked? | Through narrow, owner-authorized RPCs. Owner-side client row creation and deletion are retired, not wrapped. Invitee acceptance keeps its existing atomic RPC; the separately scoped decline path remains protected for the invitee. See [Required database work](#required-database-work). |
| Does the first version show invitation history? | No. It shows actionable received invitations and unaccepted sent invitations, not a permanent accepted/declined audit log. |
| Are public Add links included? | No. They allow movie submissions rather than bowl membership and remain in Bowl Settings → Add links. |

## Prerequisites and delivery sequence

This hub rests on two pieces of groundwork.

**Required database work.** The current write path cannot support what this
specification promises. The details and the required migrations are in
[Required database work](#required-database-work); treat that section as a
prerequisite rather than a contingency.

**The shared create-bowl controller.** The hub's `Create a bowl` action needs
the creation flow, which is not a reusable unit today:
`src/components/CreateBowlModal.jsx` is presentational, and the mutation lives
inside `src/screens/MyBowlsScreen.jsx`, which remains as a recovery directory
but must stop owning this mutation. Extract and test that controller before
building the hub.

Shipping order across both specifications:

1. Extract and test the shared create-bowl controller.
2. Audit the live schema; add invitation uniqueness, batch creation, and guarded
   revoke, with pgTAP tests and a staged rollback.
3. Ship the dashboard picker and shared grouped-list component, retaining My
   Bowls in navigation but removing its default stars.
4. Ship this hub, route outgoing invitations through the authoritative RPC, and
   remove duplicate invitation UI/mutations from Bowl Settings and My Bowls.
5. Remove My Bowls from routine navigation and reduce `/bowls` to the manual
   bowl directory, onboarding, and recovery surface. Per the companion
   specification, that route always renders and never automatically redirects;
   it is the app's one terminal destination when Home resolution is wrong.

Step 4 moves roughly three hundred lines out of `src/screens/BowlSettings.jsx`,
which `STABILITY.md` lists among the highest-risk files. Move its invitation
tests along with the code rather than rewriting them, and refresh the test-count
tripwire in `CLAUDE.md` in the same commit whenever those numbers actually
change.

## Information architecture

Route: `/invites`

Menu item:

```text
Invitations          2
```

Show `Invitations` at all times for authenticated phone/web users. Render the
rose count badge only when one or more received invitations need a response.
Keep the badge capped at `9+` using the existing navigation convention.

Page title and introduction:

```text
Invitations
Join a bowl or invite people to one you own.
```

Use three sections, in this order at every width, in one centred column
(`max-w-2xl`):

1. Invitations for you
2. Invite people
3. Waiting to join

Do not use tabs. Volumes are expected to be small, and the three sections have
different jobs that benefit from being simultaneously discoverable.

**Layout revision (September 27, 2026).** The first build used a two-column
desktop layout with the send form in a 22rem sticky sidebar. In use, the two
wide panels were almost always empty (one grey sentence each) while the form
people came for sat in the narrow column, and the destination bowl was hidden in
a `Choose a bowl` select. The page is now one column:

```text
Invitations
Join a bowl or invite people to one you own.

Invitations for you                                         1 waiting
┌──────────────────────────────────────────────────┬────────┐
│ YOU'RE INVITED                                  │ ADMIT  │
│ Sunday Double Feature                           │   1    │
│ Invited by Priya   Aug 21                       │        │
│ [ Join bowl ]  Decline                          │        │
└──────────────────────────────────────────────────┴────────┘

┌ Invite people ─────────────────────────────────────────────┐
│ Invite to                                                  │
│ (Friday Night 4 members) (Horror Club 2) (Family Picks 6)  │
│ Email addresses                                            │
│ [ jordan@… × ] [ alex@exmaple × ] sam@example.com|         │
│ 1 address needs fixing before you send.                    │
│ They'll get an email and join Friday Night…  [Send 2 inv.] │
└────────────────────────────────────────────────────────────┘

Waiting to join                                             1 pending
FRIDAY NIGHT
(M) maria@example.com   Sent Aug 21            Copy link  Revoke
```

- A received invitation is a ticket (`.invite-ticket`), the same paper as the
  slips and theater mode's stub. It is the loudest object on the page because
  it exists only while something is waiting on you.
- The bowl choice is a radio group of pills (`.choice-pill`) with each bowl's
  member count, so the destination is read before sending. The selection rules
  below are unchanged; with several bowls none is checked.
- Addresses become chips (`.email-chip`) once a separator, Enter or blur
  follows them. Invalid chips are marked, and the hint beneath the field counts
  them before Send is pressed. Backspace in an empty field takes back the last
  chip. The unfinished draft counts toward Send.
- Sent invitations are a divided list per bowl rather than a card per row.
- `Waiting to join` is omitted when the person owns no bowls.

**Second revision (October 2, 2026).** The one-column page still read as
cluttered: an introduction, counts beside headings, a ticket with an ADMIT
stub, pills, a label and a hint for the field, a sentence beside Send, and a
third section repeating each bowl's name above its pending rows. Scott signed
off a mockup that keeps every job and drops the words:

```text
Invitations

Invitations for you
 ┌─────────────────────────────── (P)┐
 │ Sunday Double Feature             │   a slip; the inviter's initial
 └───────────────────────────────────┘   on the corner
 Priya · Aug 21                [×] [Join]

Invite people
 [🥣 Friday Night] [🥣 Family Picks]      the bowl picker's tiles
 [ jordan@… × ] Add email        [Invite 2]
 ───────────────────────────────────────
 IN THE BOWL   (S) You  (C) Casey
 INVITED       (A) alex  (M) maria         dashed; tap for Copy link · Revoke
```

- A received invitation is a `.tonight-slip`, the paper the bowl page uses for
  a contributor's note. ✕ declines (after the same confirm) and Join accepts.
- Bowls are `.bowl-choice` tiles with the bowl image, like `BowlPicker`.
  Member counts are gone from them because the people are shown below.
  Revised October 2, 2026: the grid is now one row, `InviteBowlPicker`,
  naming the chosen bowl. Tapping it drops the other owned bowls down under it,
  with a check on the current one. Five tiles pushed the email field down for a
  choice made once. With one owned bowl the row is not a control. With no bowl
  chosen it is dashed and reads "Choose a bowl". A `?bowl=` hint still wins;
  without one the page starts on the home bowl when the caller owns it (Scott,
  October 2), and otherwise chooses nothing.
- The field and Invite share a row. The field's label is visually hidden and
  the hint appears only when a chip needs fixing. Invite is disabled only while
  the field is empty, so an invalid entry still gets its error on press.
- Under a divider, the chosen bowl's people come from `useBowlPeople` and
  `buildBowlPeopleRows`. Members are solid initials with names (the caller
  is "You"). Pending invitations for that bowl are dashed initials with
  the address's local part. Tapping one opens a row below the circles with the
  full address, Copy link and Revoke. It sits below rather than floating so the
  last circle on a phone cannot open off screen.
- Bowl Settings' `#sent` shortcut still picks the bowl from `?bowl=` and now
  focuses that bowl's `Invited` heading.

Where this revision and the sections below disagree, this revision wins.

Never make the page itself a modal.

## Invitations for you (received)

### Section heading

```text
Invitations for you                                       2 waiting
```

When the section is empty, its one line names the authenticated account email
(`Nothing waiting for scott@example.com right now.`) so a person can understand
why an expected invitation may not appear. Do not expose another account's
address.

### Invitation card

Each received card shows:

- bowl name as the card heading;
- inviter email when available;
- relative sent date;
- `Accept` as the primary action; and
- `Decline` as a quiet destructive/secondary action.

Example:

```text
Friday Night                                      2 hours ago
Invited by alex@example.com

[ Accept invitation ]  [ Decline ]
```

Accessible heading: `[bowl name] invitation`. The action names include the bowl
when needed: `Accept invitation to Friday Night` and
`Decline invitation to Friday Night`.

### Accept behavior

1. Disable both actions on that card and label the primary action `Joining…`.
2. Use the existing atomic acceptance operation, `accept_bowl_invite`. Do not
   add membership and update the invitation in separate client writes.
3. On success, remove the card, refresh the shared bowl context and badge, and
   navigate to the joined bowl.
4. Acquiring a first bowl may initialize it as Home under the existing default
   rules. Joining another bowl does not replace an accessible Home bowl.
5. On failure, retain the card and show its specific error without changing
   bowl context.

### Decline behavior

- Activating `Decline` opens a small confirmation dialog:
  `Decline the invitation to [bowl name]?`
- Actions are `Keep invitation` and `Decline invitation`.
- On success, remove the card and update the navigation badge without leaving
  the page. Announce `Invitation to [bowl name] declined.`
- On failure, retain the card and show the error on it.

The confirmation prevents an easy-to-miss destructive remote/button action
without making acceptance laborious.

### Empty state

Keep the heading visible even when empty, followed by one quiet line naming
the account email and no panel. Sending and sent sections remain below it.

## Invite people

### Eligibility

The bowl selector contains only bowls owned by the current user. Do not show
shared bowls disabled; that implies the permission might be locally unlockable.

Selection rules:

- When opened from Bowl Settings, preselect that accessible owned bowl.
- With exactly one owned bowl, preselect it.
- With several owned bowls from the global menu, start at `Choose a bowl`.
  Do not silently use Home or the last-opened bowl because an invitation grants
  durable membership and is easy to send to the wrong group.
- Preserve the selected destination after successful sends during this visit.
- Never change the account's Home bowl as a side effect.

If the user owns no bowls, replace the form with:

```text
Create a bowl to invite people
You can join shared bowls, but only an owner can invite new members.
[ Create a bowl ]
```

`Create a bowl` opens the shared create-bowl flow in place. It must work for
someone who belongs only to shared bowls, and it must not send them to another
screen to do it — leaving the hub loses the invitation context they came for.

### Form

```text
Invite people
They'll receive an email and join after accepting.

Bowl
[ Choose a bowl                                      v ]

Email addresses
[ friend@example.com, family@example.com               ]
Separate multiple addresses with commas, spaces, or new lines.

[ Send invitations ]
```

- Use the existing compact bowl-choice ordering for owned bowls, with names
  wrapping as needed. Show the selected bowl in full before submission.
- Use a multiline email field so the existing multi-address parsing is useful.
  Multi-address sending is new capability, not a relocation: the current Bowl
  Settings form deliberately refuses it with `Please enter one email at a time.`
- Show invalid addresses inline before submitting, but treat client-side
  normalization and de-duplication as convenience only. The batch RPC normalizes
  and de-duplicates authoritatively. The two must agree, and the server's answer
  wins.
- Button label is `Send invitation` for one valid address and
  `Send [count] invitations` for several.
- Disable the bowl selector, address field, and submit button while the batch
  settles. Capture the bowl ID and normalized addresses before starting email
  delivery.

### Send results

Invitation-row creation is authoritative; email delivery is a follow-up that
can partially fail.

| Outcome | Feedback |
| --- | --- |
| All invitation rows and emails succeed | `Sent [count] invitation(s) to [bowl name].` |
| Rows succeed and some emails fail | `[count] invitation(s) created, but [failed] email(s) could not be sent. Copy and share their invitation links below.` |
| No invitation row succeeds | Preserve the form and show `Invitations could not be created. Try again.` |
| A response is ambiguous | Preserve entered addresses and retry with the same idempotency key. The batch RPC returns already-existing invitations rather than creating second ones, so a retry after a timeout yields no duplicate row and no second live token. |

On confirmed success, clear the submitted addresses, retain the bowl selection,
refresh `Waiting to join`, and move keyboard focus to the result
message. Newly created rows appear immediately at the top of their bowl group.

Do not automatically navigate to the bowl or open Bowl Settings after sending.

## Waiting to join (sent)

### Scope and grouping

Show unaccepted invitations for every bowl the current user owns. Group them by
bowl, ordering bowl groups by the existing activity-first bowl ordering. Within
each group, show the newest invitation first.

The section count is the number of pending sent invitations. It never appears
in the main navigation badge.

Example:

```text
Waiting to join                                         3 pending

Kathryn and Scott's bowl
friend@example.com                               Yesterday
[ Copy link ]  [ Revoke ]
```

Each row shows recipient email, bowl name/group, relative creation date, and
actions. Long email addresses wrap or truncate with the full value available
to assistive technology and standard pointer disclosure.

### Copy link

- Copy the existing `/accept-invite/:token` URL.
- Announce `Invitation link copied for [email].`
- Do not expose the token in surrounding prose or logs.
- Copying does not alter invitation state or resend email.

### Revoke

- Open a confirmation dialog:
  `Revoke [email]'s invitation to [bowl name]? Their existing link will stop
  working.`
- Actions are `Keep invitation` and `Revoke invitation`.
- Revoke goes through the guarded operation in
  [Required database work](#required-database-work). It is scoped to unaccepted
  invitations and reports whether a row was actually removed.
- On success, remove the row and announce `Invitation revoked for [email].`
- On failure, retain the row and show its error.
- When the invitation was accepted before the revoke landed, the operation
  removes nothing and must say so; refresh the row into the member roster
  instead of reporting a successful revoke. The current client delete cannot do
  this. It matches on invitation id and bowl alone, so it deletes the accepted
  row and reports success.

### Empty state

```text
No pending invitations sent
Invitations you send will remain here until they are accepted or revoked.
```

If the user owns no bowls, omit this section after the send-eligibility message.

## Bowl Settings → People

Keep current members and member removal in the bowl-specific People section.
Replace the inline invite form, generated-link panel, and pending-invitation
list with one contextual card for owners:

```text
Invite people
Send or manage invitations for this bowl.
[ Invite people ]                       3 pending
```

- The button navigates to `/invites?bowl=[bowlId]#invite-people`.
- The destination bowl is accepted only after confirming the current user
  still owns it. A foreign, stale, or member-only ID is ignored.
- Preselect the bowl and focus the email field, the one thing left to do
  (October 2, 2026; it focused the `Invite people` heading before). The bowl
  page's people sheet links the same way. (Its owner-only share button in the
  header was retired in December 2026; see `calm-bowl-page.md`.)
- If pending sent invitations exist, the count links to
  `/invites?bowl=[bowlId]#sent`, with that bowl's group emphasized or filtered.
- Members who are not the owner continue to see the existing explanation that
  only the owner can invite or remove members. Do not show a disabled hub link.

Do not duplicate send/revoke mutations in Bowl Settings. Both contextual and
global entry points use the hub's single data/controller layer.

## Navigation and cross-surface behavior

- Rename the top-navigation item from `Invites` to `Invitations` for clarity.
- Render it for every authenticated phone/web user, even with zero invitations.
- The received-pending badge updates after accept, decline, account switch, app
  foreground, and authoritative reload.
- Remove the received-invitation list from My Bowls. That screen is not
  retiring — it becomes the manual bowl directory and recovery surface — but
  invitations stop being duplicated on it.
- Create-bowl invitation fields may remain: inviting initial members is part of
  bowl creation. Successful creation refreshes sent-pending data in the hub.
- Direct email acceptance links remain valid and continue to work without
  visiting the hub first.
- TV does not display or manage invitations.

## Loading, empty, and failure states

Load received invitations, owned bowl choices, and sent invitations
independently so one failure does not erase the other sections.

| State | Behavior |
| --- | --- |
| Received loading | Skeleton/`Checking for invitations…` within Received; keep Send usable if its data is ready. |
| Sent loading | Skeleton within Pending sent; keep Received actions usable. |
| Owned bowls loading | Disable only the send form with `Loading your bowls…`. |
| Received load fails | Show Retry in Received; do not report zero or clear a previously known badge from an ambiguous failure. |
| Sent load fails | Show Retry in Pending sent; preserve the send form and last good rows. |
| Owned-bowl load fails | Preserve entered addresses and show Retry; never guess a destination. |
| Offline | Existing rows may remain readable, but Accept, Decline, Send, Copy-server-dependent recovery, and Revoke explain that a connection is required. Local Copy remains available when a known link is already loaded. |
| Account changes | Clear all invitation rows, form data, selected bowl, links, and messages before loading the new account. |

Never turn a failed request into an empty state. Preserve last good data while
refreshing and prevent stale responses from a previous account or bowl choice
from overwriting current state.

## Accessibility and interaction

- Use an `h1` for Invitations and `h2` headings for Received, Invite people,
  and Waiting to join.
- Associate pending counts with their headings in visible text; do not encode
  meaning only in the menu badge.
- Every input has a persistent visible label. Error text is associated with the
  relevant field or invitation card.
- Send results use a polite status region. Load/action failures use alerts
  without moving focus unexpectedly.
- Confirmation dialogs trap focus, close with Escape, lock background scroll,
  and restore focus to the invoking action.
- While one card action is pending, disable that card's conflicting actions but
  do not freeze unrelated received or sent cards.
- Keep 44px minimum action targets, visible focus rings, logical source order,
  200% zoom support, and reduced-motion behavior.
- At narrow widths, stack card actions without forcing email addresses or bowl
  names into unusably narrow columns.

## Implementation boundaries

| Existing surface | Intended change |
| --- | --- |
| `src/screens/InvitesPage.jsx` | Become the three-section Invitations hub with independent states and responsive layout. |
| `src/hooks/usePendingInvites.js` | Remain the shared received-invitation authority and badge source; preserve last good data on load errors. |
| New sent-invitations data/controller hook | Load owned bowls' unaccepted invites; own create, email-delivery reconciliation, copy metadata, and revoke. |
| Shared invitation form/components | Reuse the email parser, bowl ordering, status patterns, and confirmation dialog behavior without copying mutations across screens. |
| `src/screens/BowlSettings.jsx` | Retain the roster; replace outgoing invitation form/list with contextual hub links. |
| `src/components/TopNav.jsx` | Always render Invitations and show the badge only for received pending invitations. This is a behavior change, not a rename: the item currently renders only while a pending invitation exists. Test the always-present item and the conditional badge separately. |
| `src/screens/MyBowlsScreen.jsx` | Remove its duplicate received-invitation rendering while it becomes the manual directory, onboarding, and recovery surface. |
| `src/components/CreateBowlModal.jsx` | Stays presentational. Retain optional initial invitations in the shared create-bowl controller extracted from `MyBowlsScreen.jsx`, route them through the batch RPC, and invalidate sent-invitation data after creation. |

### Required database work

This is a prerequisite, not a contingency. The behavior promised above cannot be
built on the current write path.

Today both invitation surfaces insert into `bowl_invites` directly from the
browser with a client-generated `crypto.randomUUID()` token, and revoke is a
bare client delete matched on invitation id and bowl. No uniqueness guarantee on
`bowl_invites` appears in `supabase/migrations/`, so a retried send inserts a
second row carrying a second live token. Under those conditions the rule "never
create duplicates merely because the email request timed out" is unenforceable,
and a revoke racing an acceptance reports success while deleting the accepted
row.

Land all five before building the hub:

1. **Audit the live schema.** The repository migrations are not proof of what is
   deployed; confirm the actual constraints and indexes on `bowl_invites` first.
   Audit and resolve existing duplicate rows before adding any uniqueness rule,
   or the migration fails on production data.
2. **Add a partial uniqueness rule** on normalized email plus bowl, restricted to
   `accepted_at is null`. Accepted history must still be able to coexist with a
   later re-invitation to the same bowl.
3. **Add a persisted idempotent batch-creation RPC.** The owner-authorized RPC
   normalizes and de-duplicates the address list, generates tokens server-side,
   and accepts a client-generated request UUID. Persist that request identity in
   a request record or equivalent constrained schema keyed to the caller; merely
   accepting a parameter is not idempotency. Bind the key to the bowl and a
   fingerprint of the normalized address set. Reusing a key with a different
   payload is an error. Retrying the same key returns the recorded per-address
   outcomes without creating another row or token, including when an invitation
   from the first result has since been accepted or revoked.

   Database writes for a batch are atomic. A syntactically invalid address or
   inaccessible bowl rejects the batch without inserts. Duplicate input
   addresses collapse to one result. For each valid address, return a status
   such as `created`, `already_pending`, or `already_member`, plus the invitation
   id and token only when a live invitation exists, so email delivery can be
   reconciled. Retire client-side row creation rather than wrapping it.
4. **Add one guarded owner revoke RPC.** It verifies current ownership, acts only
   on an invitation whose `accepted_at is null`, and returns an explicit outcome:
   `revoked`, `already_accepted`, or `not_pending`. An inaccessible or unrelated
   invitation returns a generic authorization/not-found failure without leaking
   its state. Do not retain a client-delete fallback; that would preserve the
   race this change exists to remove.
5. **Retire owner-side direct writes.** Drop the owner INSERT and DELETE policies
   once every caller uses the RPCs, and revoke any direct table privileges that
   are no longer needed. Keep owner SELECT for the sent-pending list. Preserve
   only the narrowly scoped invitee operations still needed by the received
   inbox — including decline unless it is moved to its own guarded RPC in the
   same migration — and remove the obsolete invitee UPDATE policy now that
   acceptance uses `accept_bowl_invite`. Account for the current leave cleanup,
   which deletes the leaving user's invite rows by email, before tightening
   DELETE privileges; do not silently break that path.

Cover all of it with pgTAP in `supabase/tests/`: owner versus member versus
non-member; a batch containing duplicate input and a duplicate of a live
invitation; an invalid batch leaving no partial rows; an address that is already
a member; the same key/same payload retry; same key/different payload rejection;
a retry after acceptance or revoke; revoke of an unaccepted invitation; revoke
of an invitation accepted in between; owner direct INSERT/DELETE denied after
cutover; and the preserved invitee decline/leave-cleanup behavior. Stage the
reverts in `supabase/rollback/`.

Do not broaden table grants, let recipients enumerate other invitations, or
let a bowl member send/revoke invitations through the global surface.

## Verification

Cover at minimum:

- the Invitations menu item with zero, one, ten, and failed-to-load received
  invitations;
- badge counts only received pending invitations;
- accept success/failure and atomic bowl-context refresh;
- decline confirmation, cancellation, success, and failure;
- global sending with zero, one, and several owned bowls;
- Bowl Settings preselection and rejection of stale/foreign/member-only IDs;
- one and several email addresses, duplicates within a batch, invalid input,
  partial email delivery, an ambiguous response, and an idempotent retry that
  creates no second row and no second live token;
- reuse of an idempotency key with a different bowl or address set being
  rejected without writes;
- retry after an invitation from the original result was accepted or revoked,
  without recreating it;
- a revoke that races an acceptance, reporting the acceptance rather than a
  false success;
- sent invitations grouped by bowl with copy and revoke actions;
- an invitation accepted on another device while its owner views Pending sent;
- member versus owner permissions;
- owner-side direct invitation INSERT/DELETE denied after the RPC cutover while
  received-invitation decline and leave cleanup still work;
- a user with shared bowls but no owned bowls creating a bowl from the hub;
- removal of duplicate invite UI from My Bowls and Bowl Settings;
- independent loading/error states, foreground refresh, offline behavior, and
  account switching;
- phone stacking, desktop sticky send card, long names/emails, keyboard-only
  use, confirmation focus restoration, 200% zoom, and screen-reader labels; and
- direct acceptance links and create-bowl invitations remain unchanged.
