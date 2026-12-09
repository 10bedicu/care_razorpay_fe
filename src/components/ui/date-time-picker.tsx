import { startOfDay, startOfMonth } from "date-fns";
import { Ref } from "react";
import { useTranslation } from "react-i18next";

import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { I18NNAMESPACE } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface DateTimePickerProps {
  value?: Date;
  onChange: (value: Date | undefined) => void;
  disabled?: boolean;
  /** Days this returns `true` for cannot be picked. */
  blockDate?: (date: Date) => boolean;
  /**
   * Plugin addition: days before this one cannot be picked, and the
   * calendar's dropdown starts at its month. The time of day is not limited.
   */
  minDate?: Date;
  /** `false` hides the time field and yields the picked date as is. */
  showTime?: boolean;
  hasError?: boolean;
  className?: string;
  id?: string;
  /** Passed by `FormControl` to point at the field's description and message. */
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  /** The date trigger, for react-hook-form to focus a field error. */
  ref?: Ref<HTMLButtonElement>;
}

function formatTime(date: Date | undefined) {
  if (!date) return "";
  return `${date.getHours().toString().padStart(2, "0")}:${date
    .getMinutes()
    .toString()
    .padStart(2, "0")}`;
}

/**
 * A date picker with a time field beside it, as care_fe's
 * `Common/DateTimePicker`. Values are `Date` objects.
 */
export function DateTimePicker({
  value,
  onChange,
  disabled,
  blockDate,
  minDate,
  showTime = true,
  hasError = false,
  className,
  id,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  ref,
}: DateTimePickerProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const current =
    value && !isNaN(new Date(value).getTime()) ? new Date(value) : undefined;
  const invalid = hasError || !!ariaInvalid;
  const firstDay = minDate ? startOfDay(minDate) : undefined;

  const handleDateChange = (date: Date | undefined) => {
    if (!date) {
      onChange(undefined);
      return;
    }
    const next = new Date(date);
    if (showTime) {
      const time = current ?? new Date();
      next.setHours(time.getHours(), time.getMinutes(), 0, 0);
    }
    onChange(next);
  };

  const handleTimeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const [hours, minutes] = event.target.value.split(":").map(Number);
    if (isNaN(hours) || isNaN(minutes)) return;
    const next = current ? new Date(current) : new Date();
    next.setHours(hours, minutes, 0, 0);
    onChange(next);
  };

  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row", className)}>
      <DatePicker
        ref={ref}
        date={current}
        onChange={handleDateChange}
        disablePicker={disabled}
        disabled={(date) =>
          (firstDay !== undefined && date < firstDay) ||
          (blockDate?.(date) ?? false)
        }
        startMonth={minDate ? startOfMonth(minDate) : undefined}
        label={t("expiry_date")}
        aria-describedby={ariaDescribedBy}
        aria-invalid={invalid}
        // Only grow in the row layout: as a column item `flex-1` would
        // collapse the trigger to the height of its text.
        className={cn("sm:flex-1", invalid && "border-destructive")}
      />
      {showTime && (
        <Input
          id={id}
          type="time"
          aria-label={t("expiry_time")}
          aria-describedby={ariaDescribedBy}
          aria-invalid={invalid || undefined}
          className="sm:w-[140px]"
          value={formatTime(current)}
          onChange={handleTimeChange}
          disabled={disabled || !current}
        />
      )}
    </div>
  );
}
