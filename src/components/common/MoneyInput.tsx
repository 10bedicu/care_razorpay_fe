import { ClipboardEvent, ComponentProps, FocusEvent } from "react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { fixed2, isAmountInput, sanitizeAmountPaste } from "@/lib/money";

type MoneyInputProps = Omit<
  ComponentProps<"input">,
  "type" | "value" | "defaultValue" | "onChange"
> & {
  /** The amount as typed: digits with at most two decimals, or "". */
  value: string;
  /** Called with each accepted value; typing or pasting anything else is ignored. */
  onValueChange: (value: string) => void;
  /** Rewrites the amount with two decimals when the field loses focus. */
  formatOnBlur?: boolean;
  /** Class of the group (the visible field). */
  className?: string;
};

/**
 * A rupee amount field. Keeps to digits and two decimals while typing, cleans
 * pasted amounts ("₹1,180.00", "Rs. 500"), and shows "1180.00" once left.
 * With react-hook-form: `value={field.value} onValueChange={field.onChange}
 * onBlur={field.onBlur}`; inside `FormControl` it takes the field's id and
 * aria attributes.
 */
export function MoneyInput({
  value,
  onValueChange,
  formatOnBlur = true,
  className,
  onBlur,
  onPaste,
  disabled,
  ...props
}: MoneyInputProps) {
  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    onPaste?.(event);
    if (event.defaultPrevented) {
      return;
    }
    event.preventDefault();
    const input = event.currentTarget;
    const start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? value.length;
    const next =
      value.slice(0, start) +
      sanitizeAmountPaste(event.clipboardData.getData("text")) +
      value.slice(end);
    if (isAmountInput(next)) {
      onValueChange(next);
    }
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    const formatted = fixed2(value);
    if (formatOnBlur && formatted && formatted !== value) {
      onValueChange(formatted);
    }
    onBlur?.(event);
  };

  return (
    <InputGroup className={className} data-disabled={disabled || undefined}>
      <InputGroupAddon>
        <InputGroupText className="font-medium">₹</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        type="text"
        inputMode="decimal"
        placeholder="0.00"
        {...props}
        disabled={disabled}
        value={value}
        onChange={(event) => {
          if (isAmountInput(event.target.value)) {
            onValueChange(event.target.value);
          }
        }}
        onPaste={handlePaste}
        onBlur={handleBlur}
        className="font-semibold tabular-nums"
      />
    </InputGroup>
  );
}
