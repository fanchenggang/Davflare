import { useRef, useState } from "react";

// The ref also guards submissions before React renders the disabled button.
export function usePendingAction() {
  const locked = useRef(false);
  const [pending, setPending] = useState(false);

  const run = async (action: () => void | Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    try {
      const result = action();
      if (result) {
        setPending(true);
        await result;
      }
    } finally {
      locked.current = false;
      setPending(false);
    }
  };

  return { pending, run };
}
