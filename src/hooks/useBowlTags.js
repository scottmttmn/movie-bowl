import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { getBowlTags } from "../utils/restaurants";

// The tags an anything bowl already uses, for the add sheet's chips. The add
// sheet opens from anywhere in the app, not only from the bowl's own page,
// so it reads them itself. A failed read leaves no chips; a new tag can
// still be typed, so adding never waits on this.
export default function useBowlTags(bowlId, { enabled = true, client = supabase } = {}) {
  const [answer, setAnswer] = useState({ bowlId: null, tags: [] });

  useEffect(() => {
    if (!enabled || !bowlId) return undefined;
    let cancelled = false;
    client
      .from("bowl_movies")
      .select("cuisine")
      .eq("bowl_id", bowlId)
      .not("cuisine", "is", null)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error("[useBowlTags] Failed to load tags", error);
          return;
        }
        setAnswer({ bowlId, tags: getBowlTags(data) });
      });
    return () => { cancelled = true; };
  }, [bowlId, enabled, client]);

  return answer.bowlId === bowlId ? answer.tags : [];
}
