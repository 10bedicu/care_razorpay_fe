import { CircleCheckIcon, CircleDotIcon, CircleIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Spinner } from "@/components/ui/spinner";
import { I18NNAMESPACE } from "@/lib/constants";
import {
  POS_STEPS,
  PosStep,
  PosStepState,
  posProgress,
  posStepState,
} from "@/lib/pos/status";
import { cn } from "@/lib/utils";
import { PosPayment } from "@/types/pos";

type PosStageStepperProps = {
  payment: Pick<PosPayment, "status" | "vendor_stage" | "pushed_at">;
};

/**
 * How far a waiting payment got: request sent → shown on the terminal →
 * payment. The whole stepper is one polite live region, so a screen reader
 * hears each step as the server reports it; nothing in it changes between
 * stages (the timer is elsewhere and hidden from it).
 */
export function PosStageStepper({ payment }: PosStageStepperProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const progress = posProgress(payment);

  const labels: Record<PosStep, string> = {
    sent: t("pos__step_sent"),
    terminal: t("pos__step_terminal"),
    payment: t("pos__step_payment"),
  };
  const states: Record<PosStepState, string> = {
    done: t("pos__step_state_done"),
    active: t("pos__step_state_active"),
    pending: t("pos__step_state_pending"),
  };
  const stage = progress.cancelling
    ? t("pos__cancelling")
    : progress.stage === "confirming"
      ? t("pos__stage_confirming")
      : progress.stage === "waiting_customer"
        ? t("pos__stage_waiting_patient")
        : null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
    >
      <ol className="flex flex-col gap-3">
        {POS_STEPS.map((step, index) => {
          const state = posStepState(index, progress.current);
          return (
            <li
              key={step}
              data-state={state}
              aria-current={state === "active" ? "step" : undefined}
              className="flex items-center gap-3"
            >
              <StepIcon state={state} frozen={progress.cancelling} />
              <span
                aria-hidden="true"
                className={cn(
                  "text-sm",
                  state === "pending"
                    ? "text-muted-foreground"
                    : "font-medium text-foreground"
                )}
              >
                {labels[step]}
              </span>
              <span className="sr-only">
                {t("pos__step_with_state", {
                  step: labels[step],
                  state: states[state],
                })}
              </span>
            </li>
          );
        })}
      </ol>
      {stage && <p className="text-sm text-muted-foreground">{stage}</p>}
    </div>
  );
}

function StepIcon({ state, frozen }: { state: PosStepState; frozen: boolean }) {
  if (state === "done") {
    return (
      <CircleCheckIcon
        className="size-5 shrink-0 text-green-600"
        aria-hidden="true"
      />
    );
  }
  if (state === "active" && !frozen) {
    // not a live region of its own inside this one
    return (
      <Spinner
        role={undefined}
        aria-hidden="true"
        className="size-5 shrink-0 text-primary"
      />
    );
  }
  const Icon = state === "active" ? CircleDotIcon : CircleIcon;
  return (
    <Icon
      className="size-5 shrink-0 text-muted-foreground"
      aria-hidden="true"
    />
  );
}
