import {
  ComponentType,
  lazy,
  ReactElement,
  ReactNode,
  Suspense,
  useMemo,
  useState,
} from "react";

import { RazorpayScope } from "@/components/RazorpayScope";
import type { RazorpayMethod } from "@/components/payment-options/LinkAndQrRows";
import type { CollectDraft } from "@/lib/collectDraft";
import { below, componentKey } from "@/lib/overrideChain";
import { resolveConfig } from "@/lib/pluginConfig";
import { HostForm, splitSubmit } from "@/lib/sheetTree";
import { HostInvoice } from "@/types/invoice";

// Loaded when the sheet first opens for an invoice: this file is part of the
// manifest, which every page loads.
const CollectSheetMenu = lazy(
  () => import("@/components/collect-sheet/CollectSheetMenu"),
);

/** What care_fe gives its Collect payment sheet (PaymentReconciliationSheet). */
type HostSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  facilityId: string;
  /** Absent for a payment to an account, such as an advance. */
  invoice?: HostInvoice;
  isCreditNote?: boolean;
};

type CollectPaymentSheetProps = HostSheetProps & {
  /**
   * What this override replaces, from the host's override registry: the
   * host's own sheet, or what renders another plug's override of it.
   */
  __base?: ComponentType<CollectPaymentSheetProps>;
};

/** The sheet shown: the host's own, or another plug's in its place. */
type ShownSheet = (props: CollectPaymentSheetProps) => ReactNode;

const isFunctionComponent = (
  component: ComponentType<CollectPaymentSheetProps>,
): component is ShownSheet =>
  typeof component === "function" && !component.prototype?.isReactComponent;

/**
 * care_fe's Collect payment sheet with a menu button beside Record payment
 * that offers the Razorpay methods, as its invoice page does. Registered in
 * the manifest as an override of `PaymentReconciliationSheet`.
 *
 * The sheet is the host's own, unchanged. It has no slot for a plugin, so its
 * button is found in the elements it returns (lib/sheetTree); when it is not
 * found, the sheet shows without the menu.
 *
 * Where another plug replaces the sheet, the sheet is that plug's, and the
 * menu is added to it the same way (lib/overrideChain).
 *
 * A method's sheet opens over this one, carrying what its form was filled
 * with (lib/collectDraft). Closing it closes this one too: a payment may have
 * been recorded meanwhile, and the form under it would offer to record it
 * again.
 */
export default function CollectPaymentSheet({
  __base: Base,
  ...props
}: CollectPaymentSheetProps) {
  if (!Base) return null;
  const { component, base } = below(Base);
  // only a function component's elements can be read
  if (!isFunctionComponent(component)) return <Base {...props} />;
  return (
    <SplitCollectSheet
      // the sheet's hooks run in this component: another sheet starts anew
      key={componentKey(component)}
      shown={component}
      sheetProps={base ? { ...props, __base: base } : props}
    />
  );
}

/**
 * The host's button is disabled for more than an empty amount: its form is
 * recording a payment, or is not ready to.
 */
function isBusy(submit: ReactElement, form: HostForm) {
  if ((submit.props as { disabled?: unknown }).disabled !== true) return false;
  const values = form.getValues() as { amount?: unknown } | null | undefined;
  return Number(values?.amount) > 0;
}

function SplitCollectSheet({
  shown,
  sheetProps,
}: {
  shown: ShownSheet;
  sheetProps: CollectPaymentSheetProps;
}) {
  const { facilityId, invoice, isCreditNote, open } = sheetProps;
  const [picked, setPicked] = useState<{
    method: RazorpayMethod;
    draft: CollectDraft;
  } | null>(null);
  // a sheet the page closed some other way takes its method's sheet with it
  if (!open && picked) setPicked(null);
  const meta = window.__CARE_PLUGIN_RUNTIME__?.meta?.care_razorpay_fe?.config;
  const config = useMemo(() => resolveConfig(meta), [meta]);

  // The sheet, rendered as part of this component: its hooks run here, on
  // every render and in the same order, and what it returns is the element
  // tree its footer is in.
  const sheet = shown(sheetProps);

  // As the invoice page offers its menu: for an issued invoice, not a refund.
  // A method's sheet stays whatever the invoice has become meanwhile.
  const offered =
    !!invoice &&
    (picked !== null ||
      (!isCreditNote && !invoice.is_refund && invoice.status === "issued"));

  if (!offered) return sheet;

  try {
    return splitSubmit(sheet, ({ submit, form, close }) => (
      <div
        role="group"
        data-slot="button-group"
        data-care-razorpay="split-submit"
      >
        {submit}
        <RazorpayScope>
          <Suspense fallback={null}>
            <CollectSheetMenu
              facilityId={facilityId}
              invoice={invoice}
              config={config}
              form={form}
              disabled={isBusy(submit, form)}
              active={picked?.method ?? null}
              draft={picked?.draft ?? null}
              onPick={(method, draft) => setPicked({ method, draft })}
              onClose={() => {
                setPicked(null);
                close();
              }}
            />
          </Suspense>
        </RazorpayScope>
      </div>
    ));
  } catch (error) {
    // the host's sheet as it is: recording a payment must keep working
    console.error("care_razorpay: Collect payment menu not added", error);
    return sheet;
  }
}
