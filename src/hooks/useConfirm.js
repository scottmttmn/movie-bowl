import { useCallback, useState } from "react";

// The app's stand-in for window.confirm: `await confirm({ title, ... })`
// resolves true or false like the browser's did, but the question is asked in
// the app's own ConfirmDialog, which the screen renders with `dialogProps`.
// The browser's box could not be styled, named the domain it came from, and on
// a phone looked like a system warning rather than part of the app.
export default function useConfirm() {
  const [request, setRequest] = useState(null);

  const confirm = useCallback(
    (options) => new Promise((resolve) => {
      setRequest({ ...options, resolve });
    }),
    []
  );

  const settle = (answer) => {
    request?.resolve(answer);
    setRequest(null);
  };

  const dialogProps = {
    isOpen: Boolean(request),
    title: request?.title ?? "",
    body: request?.body ?? null,
    media: request?.media ?? null,
    keepLabel: request?.keepLabel,
    confirmLabel: request?.confirmLabel,
    onKeep: () => settle(false),
    onConfirm: () => settle(true),
  };

  return [confirm, dialogProps];
}
