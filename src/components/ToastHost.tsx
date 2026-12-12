import { onSettled } from "solid-js";
import { Effect } from "effect";
import { restoreAuthToast } from "../lib/ui";
import { fromRef, getService } from "../runtime";
import { Toasts } from "../services/toasts";
import { Toaster } from "./ui/toast";

export function ToastHost() {
  const toasts = getService(Toasts);
  const items = fromRef(toasts.items);
  onSettled(restoreAuthToast);
  return (
    <Toaster
      items={items()}
      onDismiss={(id) => Effect.runSync(toasts.dismiss(id))}
    />
  );
}
