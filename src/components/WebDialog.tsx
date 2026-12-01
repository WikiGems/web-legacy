import { createSignal, onCleanup, onSettled, type ParentProps } from "solid-js";
import { Dialog, DialogBackdrop, DialogContent } from "@ui-sdk/solid/dialog";

/**
 * A Liquid Glass modal dialog powered by Vercel UI SDK Dialog: traps focus,
 * makes the page behind inert (while keeping notifications interactive),
 * locks scroll, closes on Escape or outside press, and returns focus to the
 * opener. While `busy`, dismissal is blocked.
 */
export function WebDialog(
  props: ParentProps<{
    onClose: () => void;
    labelId: string;
    class?: string;
    busy?: boolean;
    wide?: boolean;
  }>,
) {
  const opener =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  const [open, setOpen] = createSignal(false);

  onSettled(() => {
    setOpen(true);
  });

  onCleanup(() => {
    // Callers unmount WebDialog synchronously in onClose, so restore focus if
    // the dialog didn't get a closed frame to do it itself.
    if (
      opener?.isConnected &&
      (!document.activeElement || document.activeElement === document.body)
    ) {
      opener.focus();
    }
  });

  return (
    <Dialog
      open={open()}
      modal
      container={document.body}
      dismissible={!props.busy}
      persistentElements={[".toast-region"]}
      onOpenChange={(next) => {
        if (!next && !props.busy) {
          setOpen(false);
          props.onClose();
        }
      }}
    >
      <DialogBackdrop class="ui-dialog-backdrop" />
      <DialogContent
        aria-labelledby={props.labelId}
        initialFocus="content"
        finalFocus={() => opener}
        style={{ "--dialog-max-width": props.wide ? "48rem" : "32rem" }}
        class={["ui-dialog-content min-w-0 space-y-6 p-4 sm:p-8", props.class]}
      >
        {props.children}
      </DialogContent>
    </Dialog>
  );
}
