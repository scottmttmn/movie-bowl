import { createContext, useContext } from "react";
import { BOWL_KINDS } from "../utils/restaurants";

// Which kind of bowl the cards on screen belong to, and for an anything bowl
// the emoji its slips wear. A context rather than a prop because the strips,
// cards and stat line sit several layers under the bowl page, and everything
// outside a bowl page is a movie surface.
const BowlKindContext = createContext(BOWL_KINDS.movies);
const BowlEmojiContext = createContext(null);

export function BowlKindProvider({ value, emoji = null, children }) {
  return (
    <BowlKindContext.Provider value={value}>
      <BowlEmojiContext.Provider value={emoji}>{children}</BowlEmojiContext.Provider>
    </BowlKindContext.Provider>
  );
}

export function useBowlKind() {
  return useContext(BowlKindContext);
}

export function useBowlEmoji() {
  return useContext(BowlEmojiContext);
}
