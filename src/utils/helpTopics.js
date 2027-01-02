// The help guide. Every answer the ? panel can give is written here, by hand,
// with the one place it sends you. The model never writes an answer: it reads
// the question and picks one of these ids, or none, so the worst it can do is
// point at the wrong real feature -- never describe one the app lacks.
//
// `ask` is what the model reads: the questions a topic answers, in the words
// people use rather than the app's. `to` is a route; `:bowlId` is the bowl on
// screen, else the home bowl. `target` is an element id on that page, ringed
// on arrival. A test holds every route and target to the code, so moving a
// setting fails the suite rather than the help -- change the topic with it.
export const HELP_TOPICS = [
  {
    id: "how_it_works",
    ask: "How does this work; what is this app; what is a bowl; what do I do; I'm new, where do I start; getting started.",
    answer: "Everyone puts movies in the bowl. When it's time to watch, Draw picks one.",
    to: "/about",
    label: "About Movie Bowl",
  },
  {
    id: "add_movie",
    ask: "Add a movie to the bowl; put a movie in; where do I search for a movie to add; suggest a movie to the group.",
    answer: "Tap Add under the bowl, then search for a movie, an actor or a director.",
    to: "/bowl/:bowlId",
    target: "bowl-add",
    label: "Add a movie",
  },
  {
    id: "draw_movie",
    ask: "Draw or pick a movie from the bowl; how do we choose what to watch tonight; the Draw button is missing or greyed out because the bowl is empty.",
    answer: "Put a movie in the bowl first. Then Draw, under the bowl, picks one to watch.",
    to: "/bowl/:bowlId",
    target: "bowl-draw",
    label: "Draw",
  },
  {
    id: "mark_watched",
    ask: "I already watched one of my movies that is in the bowl, alone or with someone, without drawing it; mark it as watched and take it out of the bowl.",
    answer: "Open it under My Movies and tap I watched it. Pick who watched, and it leaves the bowl.",
    to: "/bowl/:bowlId",
    target: "my-movies",
    label: "My Movies",
  },
  {
    id: "solo_draw_removal",
    ask: "Stop solo draws or drawing for myself leaving the picked movie in my bowls.",
    answer: "Turn this on and what you draw for yourself leaves your bowls.",
    to: "/settings",
    target: "remove-from-bowls-on-solo-draw",
    label: "Draw for myself setting",
  },
  {
    id: "solo_draw",
    ask: "Pick a movie just for me, for a night on my own, without using the group's turn or drawing for everyone; solo draw; draw from all my bowls or across bowls.",
    answer: "Tap Draw and uncheck everyone but you, then draw from this bowl or all your bowls.",
    to: "/bowl/:bowlId",
    target: "bowl-draw",
    label: "Draw",
  },
  {
    id: "remove_own_movie",
    ask: "Delete or remove a movie I added from the bowl; take back a slip I put in.",
    answer: "Just added it? Tap its check in the add sheet. Later, open it under My Movies and tap the trash can.",
    to: "/bowl/:bowlId",
    target: "my-movies",
    label: "My Movies",
  },
  {
    id: "edit_comment",
    ask: "Change, edit or add the note or comment on a movie I added; say why I added it.",
    answer: "Open the movie under My Movies and edit its comment.",
    to: "/bowl/:bowlId",
    target: "my-movies",
    label: "My Movies",
  },
  {
    id: "favorite",
    ask: "Make one of my movies come up first when I'm picked; favorite, pin, ribbon, prefer a movie.",
    answer: "Open the movie under My Movies and tap the ribbon. When you're picked, your favorite comes up first.",
    to: "/bowl/:bowlId",
    target: "my-movies",
    label: "My Movies",
  },
  {
    id: "find_my_movie",
    ask: "Search or find a movie in my list, my movies, the watched movies or my watch history; is a movie already in there; filter my list by title.",
    answer: "Once a list is long, a magnifier sits beside My Movies, Watched and the Watch History count. Tap it and type.",
    to: "/bowl/:bowlId",
    target: "my-movies",
    label: "My Movies",
  },
  {
    id: "browse_movies",
    ask: "Go to the next or previous movie without closing it; flip, swipe or page through my movies or the watched movies one by one; see the other movie I watched the same day, or the one before or after it; use the arrow keys.",
    answer: "Open a movie in My Movies, Watched or Watch History, then swipe sideways or press ← →.",
    to: "/bowl/:bowlId",
    target: "my-movies",
    label: "My Movies",
  },
  {
    id: "return_draw",
    ask: "Undo a draw; put the drawn movie back in the bowl; we didn't end up watching it; redraw.",
    answer: "For two hours after a draw, open it under Watched and move it back to the bowl.",
    to: "/bowl/:bowlId",
    target: "watched",
    label: "Watched",
  },
  {
    id: "remove_watched",
    ask: "Delete or hide a movie from the bowl's watched list or history, after the two hours have passed.",
    answer: "The bowl's owner can open it under Watched and tap the trash can. Everyone keeps their own history.",
    to: "/bowl/:bowlId",
    target: "watched",
    label: "Watched",
  },
  {
    id: "filters",
    ask: "Only draw short movies, a genre, a rating, kid friendly, under two hours; filter what gets drawn tonight.",
    answer: "Filters next to the bowl's name narrow the draw by rating, genre and length.",
    to: "/bowl/:bowlId",
    target: "bowl-filters",
    label: "Filters",
  },
  {
    id: "finish_by",
    ask: "Make sure the movie is over by a certain time; done by 10:30, finish before bedtime or midnight; we have to be in bed by, have work tomorrow; nothing that runs too late tonight.",
    answer: "Under Length in Filters, tap the time it has to end by. Draw asks too, beside who's here.",
    to: "/bowl/:bowlId",
    target: "bowl-filters",
    label: "Filters",
  },
  {
    id: "invite_people",
    ask: "Invite, add or share with a friend, partner or family member so they can join the bowl; a code to scan to join.",
    answer: "Owners invite by email here, or show a code to scan from the people count under the bowl.",
    // Invitations picks the home bowl unless told otherwise; the question was
    // about the bowl on screen.
    to: "/invites?bowl=:bowlId",
    target: "invite-people",
    label: "Invitations",
  },
  {
    id: "accept_invite",
    ask: "Someone invited me to their bowl; join, accept or decline an invitation.",
    answer: "Invitations to other bowls wait in Invitations.",
    to: "/invites",
    label: "Invitations",
  },
  {
    id: "add_link",
    ask: "Let people without an account add movies; share a link for guests to add to the bowl.",
    answer: "An add link lets anyone add movies without an account. The owner makes one in Bowl settings.",
    to: "/bowl/:bowlId/settings",
    target: "add-links",
    label: "Add links",
  },
  {
    id: "members",
    ask: "See or remove members of a bowl; who is in this bowl; kick someone out.",
    answer: "The bowl's members are under People in Bowl settings.",
    to: "/bowl/:bowlId/settings",
    target: "people",
    label: "People",
  },
  {
    id: "leave_bowl",
    ask: "Leave a bowl I was invited to; stop being in a bowl; delete a bowl.",
    answer: "Leave a bowl, or delete one you own, at the bottom of Bowl settings.",
    to: "/bowl/:bowlId/settings",
    label: "Bowl settings",
  },
  {
    id: "draw_method",
    ask: "How the draw picks; make it fair; one person keeps getting picked; take turns; rotation; odds; more movies means more chances.",
    answer: "The bowl's owner chooses how it draws: by person, by title, or taking turns.",
    to: "/bowl/:bowlId/settings",
    target: "drawing",
    label: "Drawing settings",
  },
  {
    id: "draw_access",
    ask: "Stop someone from drawing; choose who is allowed to draw; a kid keeps drawing.",
    answer: "The bowl's owner chooses who can draw in Bowl settings.",
    to: "/bowl/:bowlId/settings",
    target: "drawing",
    label: "Drawing settings",
  },
  {
    id: "whos_here",
    ask: "Someone isn't home tonight; leave out a person who's away; only draw from the people watching; stop asking who's here before the draw; get hold to draw back.",
    answer: "Tap Draw and uncheck anyone who isn't there. Their movies sit out tonight's draws.",
    to: "/bowl/:bowlId",
    target: "bowl-draw",
    label: "Draw",
  },
  {
    id: "friends_movies",
    ask: "Watching with friends who aren't in the bowl; add a friend's movies for one night; a friend's bowl joins our draw; QR code to bring movies; take my movies back from someone's bowl.",
    answer: "Tap Draw, then + Friends. A friend scans the code to bring their own movies for tonight.",
    to: "/bowl/:bowlId",
    target: "bowl-draw",
    label: "Draw",
  },
  {
    id: "skip_seen",
    ask: "Skip movies one of us has already seen or watched recently when friends are over; why were some movies skipped tonight; stop skipping seen movies.",
    answer: "With a friend here, movies someone saw this past year sit out. Tap Draw to switch it off.",
    to: "/bowl/:bowlId",
    target: "bowl-draw",
    label: "Draw",
  },
  {
    id: "create_bowl",
    ask: "Make or create another or a new bowl; separate bowls for different people.",
    answer: "Make a new bowl from My Bowls.",
    to: "/bowls",
    label: "My Bowls",
  },
  {
    id: "anything_bowl",
    ask: "A bowl for things other than movies; chores, date ideas, board games, books, restaurants, places to go; custom bowl; tags on slips; put a link on a slip.",
    answer: "Make a new bowl from My Bowls and pick Anything. Each slip can carry a tag, to narrow the draw, and a link.",
    to: "/bowls",
    label: "My Bowls",
  },
  {
    id: "switch_bowl",
    ask: "Switch to another bowl; change my home bowl; which bowl opens first.",
    answer: "Tap the bowl's name at the top of its page to switch bowls or make one your home.",
    to: "/bowl/:bowlId",
    label: "Your bowl",
  },
  {
    id: "streaming_services",
    ask: "Tell the app which streaming services I have; Netflix, Hulu, Max; only draw what I can stream; service order.",
    answer: "Add your services and the draw favors what you can stream. Put your favorite first.",
    to: "/settings",
    target: "streaming-services",
    label: "Streaming services",
  },
  {
    id: "i_have_it",
    ask: "I own a movie on DVD, Blu-ray, Apple TV, Prime Video or another app, or it's free somewhere the app doesn't know; count a movie I already have as watchable; it says not on my services but I have it; say where my copy is; open a movie I bought.",
    answer: "Open the movie and tap “I have it”, then where. It counts as one of your services wherever it's drawn.",
    to: "/bowl/:bowlId",
    target: "my-movies",
    label: "My Movies",
  },
  {
    id: "rent",
    ask: "Rent or buy a movie that isn't streaming; the drawn movie isn't on any of my services; which store to rent from; turn off rental buttons.",
    answer: "When none of your services carry the drawn movie, it offers a rental from the store you pick here.",
    to: "/settings",
    target: "rent-from",
    label: "Rentals",
  },
  {
    id: "previews",
    ask: "Play trailers or previews before the movie; theater mode; captions on previews; turn previews off.",
    answer: "Turn on Previews first in the bowl's Filters. A camera under the bowl shows it's on.",
    to: "/settings",
    target: "playback",
    label: "Previews & playback",
  },
  {
    id: "log_watched",
    ask: "Record a movie I watched outside the app; add something to my watch history by hand, or on a past date.",
    answer: "Tap + in Watch History, or tap the day you watched it on its calendar.",
    to: "/watch-list",
    label: "Watch History",
  },
  {
    id: "watch_history_view",
    ask: "See my watch history as a calendar or as a list; switch the view; how many movies I watched this year or in another year.",
    answer: "The switch beside the count in Watch History flips between list and calendar. Tap the year for another.",
    to: "/watch-list",
    target: "watch-history-view",
    label: "Watch History",
  },
  {
    id: "personal_comment",
    ask: "Write what I thought of a movie I watched; review it in words; private notes on watched movies; delete from my history.",
    answer: "Open any movie in Watch History to add your own private comment, or remove it.",
    to: "/watch-list",
    label: "Watch History",
  },
  {
    id: "rate_movie",
    ask: "Rate a movie I watched; thumbs up or thumbs down; change or clear my rating; see what everyone in my bowl thought of a movie, or how the others rated it.",
    answer: "Open any movie in Watch History and tap a thumb. In a bowl, rate one to see how everyone else rated it.",
    to: "/watch-list",
    label: "Watch History",
  },
  {
    id: "share_watch_history",
    ask: "Share what I've watched with a friend; send someone my watch history or watched list; a link to my movies; stop sharing it.",
    answer: "In Watch History, tap ⋯ then Share for a private link. Anyone with it can look; turn it off any time.",
    to: "/watch-list",
    target: "watch-history-more",
    label: "Share Watch History",
  },
  {
    id: "recommend_movie",
    ask: "Recommend a movie to a friend; send or text someone a movie I liked; tell someone to watch something.",
    answer: "Open a movie you've watched and tap the paper plane. They get a link, and can add it to their own bowl.",
    to: "/watch-list",
    label: "Watch History",
  },
  {
    id: "import_history",
    ask: "Bring my watch history or ratings from Letterboxd, IMDb, Trakt or a spreadsheet; import my watched movies or diary; move over from another app.",
    answer: "In Watch History, tap ⋯ then Import, and choose the export file from Letterboxd, IMDb or a CSV.",
    to: "/watch-list",
    target: "watch-history-more",
    label: "Import watch history",
  },
  {
    id: "export_history",
    ask: "Export or download my watch history; get my watched movies out as a CSV; take my data to Letterboxd.",
    answer: "In Watch History, tap ⋯ then Export. The CSV opens in Letterboxd's importer or a spreadsheet.",
    to: "/watch-list",
    target: "watch-history-more",
    label: "Export watch history",
  },
  {
    id: "tv",
    ask: "Use Movie Bowl on the TV; Google TV; get the TV app; Fire TV or a smart TV; sign in on the television; draw on the big screen.",
    answer: "Google TV: ask under ☰ › On your TV. Any TV: open moviebowl.app/tv, then enter its code here.",
    to: "/activate-tv",
    label: "Connect a TV",
  },
  {
    id: "display_name",
    ask: "Change my name; what others see me as; my display name.",
    answer: "Change the name others see in Settings.",
    to: "/settings",
    target: "display-name",
    label: "Profile",
  },
  {
    id: "connect_assistant",
    ask: "Use Movie Bowl from Claude, Meta Muse or another AI assistant; connect Claude or Muse; have an assistant add a movie or draw for me, by voice or chat.",
    answer: "Connect Claude or Meta Muse, then just ask it to add a movie or draw.",
    to: "/settings",
    target: "connect-assistant",
    label: "Connect an assistant",
  },
  {
    id: "delete_account",
    ask: "Delete my account; remove all my data; sign out everywhere.",
    answer: "Delete your account at the bottom of Settings.",
    to: "/settings",
    target: "account",
    label: "Account",
  },
];

const BY_ID = new Map(HELP_TOPICS.map((topic) => [topic.id, topic]));

export function getHelpTopic(id) {
  return BY_ID.get(String(id || "")) || null;
}

// Where a topic goes. A bowl route needs a bowl: the one on screen, else
// home; with neither there is no bowl to open, so My Bowls is the answer. A
// bowl in the query is only a hint, and is dropped when there is none.
export function resolveHelpDestination(topic, bowlId) {
  if (!topic) return null;
  const [path, query] = topic.to.split("?");
  if (bowlId) return topic.to.replaceAll(":bowlId", encodeURIComponent(bowlId));
  return path.includes(":bowlId") ? "/bowls" : path + (query && !query.includes(":bowlId") ? `?${query}` : "");
}

export function helpTopicRoute(topic) {
  return topic.to.split("?")[0];
}

export const HELP_QUESTION_MAX_LENGTH = 200;
