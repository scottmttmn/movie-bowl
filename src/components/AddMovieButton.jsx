export default function AddMovieButton({ id, onClick, disabled = false, variant = "secondary", label = "Add a movie" }) {
    const buttonClass = { primary: "btn btn-primary", paper: "btn btn-paper" }[variant] || "btn btn-secondary";

    // Away from the bowl the header's + is named "Add a movie", so this one
    // says which bowl to screen readers while showing the same words and mark.
    return (
      <button
        id={id}
        onClick={onClick}
        disabled={disabled}
        aria-label={`${label} to this bowl`}
        className={`${buttonClass} ${variant === "paper" ? "min-w-0 gap-1.5 whitespace-nowrap px-2.5 max-[359px]:text-sm" : "min-w-40"} disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        {label}
      </button>
    );
  }
