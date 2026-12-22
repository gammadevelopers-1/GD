"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { dropSpaces } from "@/lib/auth/spaces";

// A type="email" field hides spaces from the page, so this is a text field.
function EmailInput({
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type">) {
  return (
    <Input
      inputMode="email"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      pattern="[^@]+@[^@]+\.[^@]+"
      title="Enter a full email address"
      {...props}
      type="text"
      onChange={(event) => {
        dropSpaces(event.currentTarget);
        onChange?.(event);
      }}
    />
  );
}

export { EmailInput };
