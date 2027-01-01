# Join on the couch

Status: built January 1, 2027 on web. Migration
`20270101190000_add_bowl_join_codes.sql` ships with the next release.

## The idea

Inviting the person next to you meant typing their email and waiting for a
mail. Scott approved this on January 1, 2027: a code they scan puts them in the
bowl in seconds. Email invitations stay as they are, for people who are not in
the room.

## How it works

- The people sheet, opened from the people count under the bowl, has a QR
  button beside **Invite people**. Only the owner sees either, on movie bowls
  and anything bowls alike, and not in the sheet Draw opens.
- It shows a code framed in the bowl's rose, where the friends' code for one
  evening is sky blue, with the time left and Share link.
- Whoever scans it (`/join/:token`) signs in, or makes an account, and is a
  member. There is no page to confirm: pointing a camera at it was the yes.
- The owner's sheet reads the roster every three seconds while the code is up,
  and goes back to the list when someone new is in it.

## The code

- Ten minutes, one person. When the time runs out on screen the next code takes
  its place, and after someone joins, opening it again makes a new one.
- Reopening the sheet shows the same code while it has five minutes left. Under
  that a new one is made, because the other person may still have to sign in.
  The older one keeps the time it had, since it may have been sent as a link.
- Someone already in the bowl goes to it without spending the code.
- A used code never admits again, so it cannot undo a removal, and a code made
  by someone who has since handed the bowl over admits nobody.
- Joining this way marks the person's own pending email invitation to that bowl
  as accepted, so it leaves both lists.
- `bowl_join_codes` is sealed: `get_bowl_join_code` (owner only) and
  `join_bowl_with_code` are its only readers and writers. The time left is sent
  as seconds, so a phone with a wrong clock still counts down correctly.

## A friend visiting tonight

Someone who came through **+ Friends** and then joins keeps the movies they
brought until their visit ends, and is counted once meanwhile.

## Not built

- No code on the television, where the owner's account is whoever holds the
  remote.
- No code that lets several people in: each person scans their own.
