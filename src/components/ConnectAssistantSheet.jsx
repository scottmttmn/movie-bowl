import { useRef, useState } from "react";
import useModalFocus from "../hooks/useModalFocus";
import CopyButton from "./CopyButton";
import { getMuseConnection } from "../utils/museConnection";
import bowlImage from "../assets/movie-bowl.webp";

const CLAUDE_CONNECTORS_URL = "https://claude.ai/customize/connectors";
const MUSE_URL = "https://muse.ai";

// How someone points an assistant at Movie Bowl. Claude's steps use its own
// button names (claude.com/docs/connectors/custom/add-unlisted); Muse has no
// such button for everyone, so its connector is asked for in chat. The
// approval itself is AssistantConsentPage. Another assistant joins once it has
// been tried against production. See output/designs/assistant-connector.md.
export default function ConnectAssistantSheet({ onClose, getInvoker = null }) {
  // Whichever deploy this is: staging's accounts only exist on staging.
  const address = `${window.location.origin}/api/mcp`;
  const muse = getMuseConnection({ address, supabaseUrl: import.meta.env.VITE_SUPABASE_URL });
  const [assistant, setAssistant] = useState("claude");
  const dialog = useRef(null);
  useModalFocus(dialog, { getInvoker, onEscape: onClose });

  return (
    <div className="modal-overlay z-50" role="presentation">
      <div ref={dialog} tabIndex={-1} className="modal-surface max-h-[92dvh] max-w-lg overflow-y-auto p-5 sm:p-7" role="dialog" aria-modal="true" aria-labelledby="assistant-title">
        <div className="mb-4 flex items-center justify-between">
          <h3 id="assistant-title" className="section-title text-xl">Connect an assistant</h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>✕</button>
        </div>

        <ChatPicture />

        {muse && (
          <div role="radiogroup" aria-label="Assistant" className="mt-5 grid grid-cols-2 gap-2 text-sm">
            <Choice checked={assistant === "claude"} onSelect={() => setAssistant("claude")} title="Claude" />
            <Choice checked={assistant === "muse"} onSelect={() => setAssistant("muse")} title="Meta Muse" />
          </div>
        )}

        {assistant === "muse" ? (
          <ol className="mt-6 space-y-5">
            <Step n={1} title="Send this to Muse">
              {/* Long, and for Muse to read: its opening lines are enough to know it by. */}
              <CopyBox value={muse.message} ariaLabel="Copy message">
                <span className="line-clamp-2 text-sm text-slate-200">{muse.message}</span>
              </CopyBox>
              <a href={MUSE_URL} target="_blank" rel="noreferrer" className="btn btn-primary mt-2.5 w-full sm:w-auto">
                Open Muse <span aria-hidden="true" className="ml-1.5">↗</span>
              </a>
            </Step>
            <Step n={2} title="Open its link and paste this client ID">
              <CopyBox value={muse.clientId} ariaLabel="Copy client ID">
                <span className="break-all font-mono text-sm text-white">{muse.clientId}</span>
              </CopyBox>
            </Step>
            <Step n={3} title="Tap Connect" />
          </ol>
        ) : (
          <ol className="mt-6 space-y-5">
            <Step n={1} title="Copy this address">
              <CopyBox value={address} ariaLabel="Copy address">
                <span className="break-all font-mono text-sm text-white">{address.replace(/^https?:\/\//, "")}</span>
              </CopyBox>
            </Step>
            <Step n={2} title="Paste it into Claude">
              <p className="mt-0.5 text-sm text-slate-400">Add › Add custom connector</p>
              <a href={CLAUDE_CONNECTORS_URL} target="_blank" rel="noreferrer" className="btn btn-primary mt-2.5 w-full sm:w-auto">
                Open Claude&apos;s connectors <span aria-hidden="true" className="ml-1.5">↗</span>
              </a>
            </Step>
            <Step n={3} title="Tap Connect" />
          </ol>
        )}
      </div>
    </div>
  );
}

function Choice({ checked, onSelect, title }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onSelect}
      className={`rounded-xl px-3 py-2.5 text-center font-semibold ring-1 ring-inset transition ${checked ? "bg-rose-500/15 text-white ring-rose-400/60" : "bg-slate-800/60 text-slate-300 ring-slate-700/60 hover:bg-slate-800"}`}>
      {title}
    </button>
  );
}

function CopyBox({ value, ariaLabel, children }) {
  return (
    <div className="mt-2 flex items-center gap-2 rounded-xl bg-slate-950/70 py-2 pl-3.5 pr-2 ring-1 ring-inset ring-slate-700/80">
      <div className="min-w-0 flex-1">{children}</div>
      <CopyButton value={value} ariaLabel={ariaLabel} />
    </div>
  );
}

function Step({ n, title, children }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-semibold text-slate-200 ring-1 ring-inset ring-slate-700">{n}</span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="font-semibold text-slate-100">{title}</p>
        {children}
      </div>
    </li>
  );
}

// What connecting gets you, shown as the exchange itself.
function ChatPicture() {
  return (
    <div role="img" aria-label="Asking an assistant to add Heat to your bowl" className="space-y-2.5 rounded-2xl bg-slate-950/50 p-4 ring-1 ring-inset ring-slate-800">
      <p className="ml-auto w-fit rounded-2xl rounded-br-md bg-slate-700 px-3.5 py-2 text-sm text-white">Add Heat to my bowl</p>
      <div className="flex items-end gap-2">
        <img src={bowlImage} alt="" className="h-9 w-9 object-contain" />
        <p className="w-fit rounded-2xl rounded-bl-md bg-slate-800/70 px-3.5 py-2 text-sm text-slate-200">Added Heat (1995) to Friday Night.</p>
      </div>
    </div>
  );
}
