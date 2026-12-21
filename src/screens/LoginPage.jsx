import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import bowlImage from "../assets/movie-bowl.webp";

// A home-screen app on iPhone or iPad cannot be signed in by the email's
// link -- it opens Safari -- so there the screen asks only for the code.
function isInstalledApp() {
  try {
    if (window.navigator.standalone === true) return true;
    return Boolean(window.matchMedia?.("(display-mode: standalone)").matches);
  } catch {
    return false;
  }
}

export default function LoginPage() {
  const { signIn, verifyEmailCode } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [codeError, setCodeError] = useState(null);
  const [installedApp] = useState(isInstalledApp);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const from = location.state?.from;
  const returnPath = from?.pathname
    ? `${from.pathname}${from.search || ""}${from.hash || ""}`
    : "/";
  const redirectTo = from?.pathname
    ? `${window.location.origin}${returnPath}`
    : window.location.origin;
  // Supabase sends 6 digits by default and allows up to 10.
  const codeIsComplete = code.length >= 6;

  // The code finishes sign-in on the device that asked for it, which is the
  // only way a home-screen app on iOS can sign in: the link opens Safari.
  const handleVerify = async (e) => {
    e.preventDefault();
    if (isVerifying || !codeIsComplete) return;

    setIsVerifying(true);
    setCodeError(null);

    try {
      const { error } = await verifyEmailCode(email, code);
      if (error) {
        setCodeError("That code didn't work.");
        return;
      }
      navigate(returnPath, { replace: true });
    } catch (err) {
      setCodeError("That code didn't work.");
      console.error("[LoginPage] verifyEmailCode failed", err);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleUseAnotherEmail = () => {
    setSent(false);
    setCode("");
    setCodeError(null);
  };

  // Submit the email to Supabase Auth to send a magic link.
  const handleSubmit = async (e) => {
    e.preventDefault();

    // Prevent double submissions
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const { error } = await signIn(email, redirectTo);

      if (error) {
        setErrorMessage(error.message || "Could not send the sign-in email.");
        return;
      }

      setSent(true);
    } catch (err) {
      setErrorMessage("Could not send the sign-in email. Please try again.");
      console.error("[LoginPage] signIn failed", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="page-container flex min-h-screen items-center py-10">
      <div className="page-hero mx-auto w-full max-w-md text-center">
        <img src={bowlImage} alt="" aria-hidden="true" className="mx-auto mb-3 h-32 w-32 object-contain" />
        <p className="eyebrow text-rose-300">Movie Bowl</p>
        <h1 className="mb-5 mt-2 text-3xl font-semibold leading-tight tracking-tight text-slate-50">
          Stop searching. <br />Start watching.
        </h1>

        {location.state?.accountDeleted && (
          <p className="status-success mb-4 text-left" role="status">
            Your account was permanently deleted.
          </p>
        )}

        {sent ? (
          <form onSubmit={handleVerify} className="flex flex-col gap-3 text-left">
            <p className="status-success" role="status">
              {installedApp
                ? "Enter the code from your email."
                : "Check your email. Tap the link, or enter the code."}
            </p>
            <input
              id="login-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="Code from your email"
              placeholder="Code"
              maxLength={10}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="input-field text-center text-2xl tracking-[0.4em] placeholder:text-base placeholder:tracking-normal"
            />
            <button
              type="submit"
              disabled={isVerifying || !codeIsComplete}
              className="btn btn-primary disabled:opacity-50"
            >
              {isVerifying ? "Signing in..." : "Sign in"}
            </button>
            {codeError && <p className="status-error">{codeError}</p>}
            <button type="button" onClick={handleUseAnotherEmail} className="btn btn-ghost text-sm">
              Use a different email
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 text-left">
            <input
              id="login-email"
              name="email"
              type="email"
              required
              aria-label="Email"
              autoComplete="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
            />
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn btn-primary disabled:opacity-50"
            >
              {isSubmitting ? "Sending..." : installedApp ? "Email me a code" : "Email me a sign-in link"}
            </button>
            {errorMessage && (
              <p className="status-error">{errorMessage}</p>
            )}
          </form>
        )}

        <div className="mt-6 border-t border-slate-800 pt-4">
          <Link to="/about" className="btn btn-ghost w-full text-sm">
            How it works
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
