import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { Ref, useState } from "react";
import { useTranslation } from "react-i18next";

import { I18NNAMESPACE } from "@/lib/constants";
import { cn } from "@/lib/utils";

import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface DatePickerProps {
  date?: Date;
  onChange?: (date?: Date) => void;
  disabled?: (date: Date) => boolean;
  className?: string;
  disablePicker?: boolean;
  dateFormat?: string;
  /** Plugin addition: the first month the calendar's dropdown offers. */
  startMonth?: Date;
  /**
   * Plugin addition: read before the date by screen readers only. It is part
   * of the trigger's text, so the trigger's name always holds the date as
   * shown, in the short or the long form.
   */
  label?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  /** Plugin addition: the trigger, e.g. for react-hook-form to focus. */
  ref?: Ref<HTMLButtonElement>;
}

export function DatePicker({
  date,
  onChange,
  disabled,
  className,
  disablePicker,
  dateFormat = "PPP",
  startMonth,
  label,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  ref,
}: DatePickerProps) {
  const { t } = useTranslation(I18NNAMESPACE);

  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        ref={ref}
        appearance="field"
        className={cn(
          "w-full justify-start text-left font-normal sm:w-auto",
          !date && "text-placeholder-foreground",
          className,
        )}
        disabled={disablePicker}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid || undefined}
      >
        <CalendarIcon className="mr-0 size-4 shrink-0" aria-hidden="true" />
        {label && <span className="sr-only">{`${label}: `}</span>}
        <span className="truncate">
          {date ? (
            <>
              <span className="block sm:hidden">
                {format(date, "MMM d, yyyy")}
              </span>
              <span className="hidden sm:block">
                {format(date, dateFormat)}
              </span>
            </>
          ) : (
            <span>{t("pick_a_date")}</span>
          )}
        </span>
      </PopoverTrigger>
      <PopoverContent
        className="w-auto max-w-[calc(100vw-2rem)] p-0"
        align="start"
      >
        <Calendar
          className="[--cell-size:min(--spacing(10),calc((100vw-4rem)/7))]"
          mode="single"
          selected={date}
          onSelect={(date) => {
            onChange?.(date);
            setOpen(false);
          }}
          captionLayout="dropdown"
          startMonth={startMonth}
          endMonth={new Date(2100, 11, 31)}
          autoFocus
          disabled={disabled}
        />
      </PopoverContent>
    </Popover>
  );
}
