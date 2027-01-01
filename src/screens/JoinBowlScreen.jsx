import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import BowlIllustration from "../components/BowlIllustration";
import ScreenLoading from "../components/ScreenLoading";
import usePendingInvites from "../hooks/usePendingInvites";
import { joinBowlWithCode } from "../lib/bowlInvites";

/**
 * Where scanning a bowl's join code lands, once signed in: straight into the
 * bowl. It only shows itself when that did not work.
 */
export default function JoinBowlScreen() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { reloadInvites } = usePendingInvites();
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await joinBowlWithCode(token);
      if (cancelled) return;
      if (!result.ok) {
        setFailure(result);
        return;
      }
      // Joining answers an email invitation to the same bowl, so the badge
      // that counted it has to ask again.
      void reloadInvites();
      navigate(`/bowl/${result.bowlId}`, { replace: true });
    })();
    return () => {
      cancelled = true;
    };
  }, [token, attempt, navigate, reloadInvites]);

  if (!failure) return <ScreenLoading />;

  return (
    <div className="page-container max-w-lg pb-16">
      <div className="mt-10 flex flex-col items-center gap-4 text-center">
        <BowlIllustration className="h-20 w-28 opacity-60" />
        <p role="alert" className="text-slate-300">{failure.message}</p>
        {failure.code === "join_failed" ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setFailure(null);
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </button>
        ) : (
          <Link to="/" className="btn btn-secondary">Open Movie Bowl</Link>
        )}
      </div>
    </div>
  );
}
