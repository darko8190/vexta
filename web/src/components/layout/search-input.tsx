"use client";

import { useLayoutEffect, useRef } from "react";
import { Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupTextarea } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";

/** Three lines at most; past that the field scrolls inside itself. */
const MAX_HEIGHT = 84;

export function SearchInput({
  value,
  onChange,
  placeholder = "Rechercher…",
  id,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /**
   * Set when the field has a visible label pointing at it. The aria-label below is then
   * dropped: it would win over the label somebody can actually see, and a screen reader would
   * read out the placeholder instead of the word on screen.
   */
  id?: string;
  /** For a caller that needs the field to fill its cell rather than stop at 288 px. */
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // One line, growing by a line when what is typed (or the hint) no longer fits: on a phone
  // the whole search stays readable instead of sliding out of the left edge of the field.
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, MAX_HEIGHT)}px`;
  }, [value, placeholder]);

  return (
    <InputGroup
      // A whole line of its own on a phone, even in a row it shares with buttons.
      className={cn("w-full sm:w-72 max-sm:w-full max-sm:basis-full", className)}
    >
      <InputGroupAddon className="self-start pt-2">
        <Search />
      </InputGroupAddon>
      <InputGroupTextarea
        ref={ref}
        id={id}
        rows={1}
        value={value}
        // A search is one line of words: Enter adds nothing, and a pasted line break becomes a space.
        onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, " "))}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        aria-label={id ? undefined : placeholder}
        className="field-sizing-fixed min-h-0 overflow-y-auto py-1.5 leading-5"
      />
    </InputGroup>
  );
}
